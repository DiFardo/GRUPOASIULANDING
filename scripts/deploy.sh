#!/usr/bin/env bash
# Despliegue completo de grupoasiu.com en HestiaCP. Ejecutar como root en el VPS:
#   bash /home/canelito/apps/grupoasiu/scripts/deploy.sh
# Variables sobreescribibles: HESTIA_USER, DOMAIN, REPO_URL
set -euo pipefail

HESTIA_USER="${HESTIA_USER:-canelito}"
DOMAIN="${DOMAIN:-grupoasiu.com}"
REPO_URL="${REPO_URL:-https://github.com/DiFardo/GRUPOASIULANDING.git}"

APP_DIR="/home/$HESTIA_USER/apps/grupoasiu"
PUBLIC_DIR="/home/$HESTIA_USER/web/$DOMAIN/public_html"
NGINX_DIR="/home/$HESTIA_USER/conf/web/$DOMAIN"
PORT=4321

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }
as_user() { runuser -u "$HESTIA_USER" -- bash -lc "$*"; }

[[ $EUID -eq 0 ]] || die "Ejecuta este script como root."
id "$HESTIA_USER" &>/dev/null || die "No existe el usuario '$HESTIA_USER' (mira: ls -1 /home)."
[[ -d "/home/$HESTIA_USER/web/$DOMAIN" ]] \
  || die "El dominio $DOMAIN no existe en Hestia. Créalo en Web → Añadir dominio web."

log "Comprobando shell de $HESTIA_USER"
current_shell=$(getent passwd "$HESTIA_USER" | cut -d: -f7)
if [[ "$current_shell" != */bash ]]; then
  /usr/local/hestia/bin/v-change-user-shell "$HESTIA_USER" bash
  log "Shell cambiada a bash"
fi

log "Comprobando Node, pnpm y PM2"
command -v node >/dev/null || die "Node no está instalado. Paso 2 de docs/deploy-hestia.md."
node_major=$(node -p 'process.versions.node.split(".")[0]')
(( node_major >= 22 )) || die "Se requiere Node 22+; tienes $(node -v)."
command -v pnpm >/dev/null || npm install -g pnpm@11.9.0
command -v pm2  >/dev/null || npm install -g pm2

log "Código en $APP_DIR"
install -d -o "$HESTIA_USER" -g "$HESTIA_USER" "/home/$HESTIA_USER/apps"
if [[ -d "$APP_DIR/.git" ]]; then
  chown -R "$HESTIA_USER:$HESTIA_USER" "$APP_DIR"
  as_user "cd '$APP_DIR' && git pull --ff-only"
else
  rm -rf "$APP_DIR"
  runuser -u "$HESTIA_USER" -- git clone "$REPO_URL" "$APP_DIR"
fi
chown -R "$HESTIA_USER:$HESTIA_USER" "$APP_DIR"
as_user "cd '$APP_DIR' && git log -1 --oneline"

log "Variables de entorno"
if [[ ! -f "$APP_DIR/.env" ]]; then
  install -o "$HESTIA_USER" -g "$HESTIA_USER" -m 600 "$APP_DIR/.env.example" "$APP_DIR/.env"
  die "Nuevo $APP_DIR/.env creado. Rellénalo (GHL, Stripe, Turnstile, SMTP) y vuelve a ejecutar este script."
fi
empty=$(grep -E '^(GHL_API_KEY|GHL_LOCATION_ID|STRIPE_SECRET_KEY|PUBLIC_TURNSTILE_SITE_KEY|TURNSTILE_SECRET_KEY|SMTP_HOST|SMTP_USER|SMTP_PASS|MAIL_FROM_EMAIL)=' "$APP_DIR/.env" \
  | grep -E '=$' || true)
if [[ -n "$empty" ]]; then
  printf '\n\033[1;33mAviso: variables vacías en .env:\033[0m\n%s\n' "$empty"
  printf 'El sitio compilará, pero esos servicios quedarán desactivados.\n'
fi

log "Instalando dependencias y compilando"
as_user "cd '$APP_DIR' && pnpm install --frozen-lockfile"
as_user "cd '$APP_DIR' && NODE_OPTIONS=--max-old-space-size=1024 pnpm build" \
  || die "El build falló. Revisa la salida anterior (suele ser RAM: añade swap)."
[[ -f "$APP_DIR/dist/server/entry.mjs" ]] || die "No se generó dist/server/entry.mjs"

log "Publicando estáticos en $PUBLIC_DIR"
rsync -a --delete "$APP_DIR/dist/client/" "$PUBLIC_DIR/"
chown -R "$HESTIA_USER:$HESTIA_USER" "$PUBLIC_DIR"

log "Arrancando PM2"
as_user "cd '$APP_DIR' && (pm2 describe grupoasiu >/dev/null 2>&1 && pm2 restart grupoasiu --update-env || pm2 start ecosystem.config.cjs)"
as_user "pm2 save"

if ! systemctl is-enabled "pm2-$HESTIA_USER" >/dev/null 2>&1; then
  startup_cmd=$(env PATH="$PATH" pm2 startup systemd -u "$HESTIA_USER" --hp "/home/$HESTIA_USER" | grep -E 'env PATH=' | tail -1 || true)
  [[ -n "$startup_cmd" ]] && eval "${startup_cmd#sudo }"
fi

for _ in {1..15}; do
  curl -fsS -o /dev/null "http://127.0.0.1:$PORT/" && break
  sleep 1
done
curl -fsSI "http://127.0.0.1:$PORT/" | head -1 || die "Node no responde en 127.0.0.1:$PORT. Mira: pm2 logs grupoasiu"

log "Proxy /api en nginx"
conf_file="$NGINX_DIR/nginx.ssl.conf_api"
[[ -d "$NGINX_DIR/ssl" ]] || conf_file="$NGINX_DIR/nginx.conf_api"
if [[ ! -f "$conf_file" ]]; then
  cat > "$conf_file" <<'EOF'
# /api/*  ->  Astro (Node) en PM2
location /api/ {
    proxy_pass http://127.0.0.1:4321;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Connection "";
    proxy_read_timeout 60s;
}

error_page 404 /404.html;
EOF
  chown "$HESTIA_USER:$HESTIA_USER" "$conf_file"
fi
nginx -t && systemctl reload nginx

log "Verificación"
curl -fsSI "https://$DOMAIN/" | head -1
curl -s -X POST "https://$DOMAIN/api/contacto" -H 'Content-Type: application/json' -d '{}' | head -c 200
printf '\n\n\033[1;32mDespliegue completado.\033[0m\n'
printf 'Actualizar en el futuro: volver a ejecutar este script.\n'
