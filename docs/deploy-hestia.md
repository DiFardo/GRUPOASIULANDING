# Despliegue en un VPS con HestiaCP

Guía para publicar este proyecto (Astro + rutas `/api`) en un VPS con HestiaCP.

## Cómo queda montado

```
Internet → nginx (Hestia, SSL) ─┬─ /       → HTML estático en public_html (Apache/nginx)
                                 └─ /api/*  → proxy_pass http://127.0.0.1:4321 (Node + PM2)
```

- Hestia sirve las páginas ya prerenderizadas desde `public_html` (rápido, sin Node de por medio).
- Solo las rutas `/api/*` (`/api/contacto`, `/api/lead`, `/api/checkout`, `/api/webhooks/stripe`) van al servidor Node que se mantiene vivo con PM2.
- El proyecto compila con el adaptador `@astrojs/node` (standalone) salvo que exista la variable `VERCEL` o `DEPLOY_TARGET=vercel`.

En los comandos de abajo el usuario de Hestia es `canelito` (compruébalo con `ls -1 /home`)
y el dominio `grupoasiu.com`; cámbialos si tu instalación usa otros.

## 1. DNS y dominio en el panel

1. Crea el registro DNS `A` de `grupoasiu.com` (y `www`) apuntando a la IP del VPS.
2. En Hestia: **Web → Añadir dominio web**, dominio `grupoasiu.com` (marca `www` como alias).
3. En **Editar dominio → SSL**: activa *Let's Encrypt* y luego *Forzar HTTPS*.
4. Deja el *Proxy* activado (nginx delante de Apache, es el valor por defecto).

## 2. Node.js, pnpm y PM2 en el VPS

Astro 7 necesita Node 22.12 o superior (el repo usa Node 22 en `Dockerfile`).

```bash
sudo apt update
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs build-essential
sudo npm install -g pm2 pnpm@11.9.0
node -v   # v22.x
```

## 3. Código y variables de entorno

```bash
sudo mkdir -p /home/canelito/apps
sudo chown canelito:canelito /home/canelito/apps

su - canelito
git clone https://github.com/DiFardo/GRUPOASIULANDING.git /home/canelito/apps/grupoasiu
cd /home/canelito/apps/grupoasiu
cp .env.example .env
nano .env        # GHL_*, STRIPE_*, TURNSTILE_*, SMTP_*, PUBLIC_TURNSTILE_SITE_KEY
```

> El `clone` debe hacerse como el usuario Hestia (`su - canelito`). Si se hizo como `root`,
> `canelito` no podrá crear `.env` ni escribir en `dist/`; corrígelo desde root con
> `chown -R canelito:canelito /home/canelito/apps/grupoasiu`.

> **Si el repo es privado:** el `clone` por HTTPS pide usuario y contraseña, y GitHub ya no
> acepta contraseñas. Usa una *deploy key* (solo lectura) generada en el VPS y añádela en
> **GitHub → Settings → Deploy keys** del repositorio:
>
> ```bash
> ssh-keygen -t ed25519 -C "vps-grupoasiu" -f ~/.ssh/id_ed25519 -N ""
> cat ~/.ssh/id_ed25519.pub   # pegar en GitHub → Deploy keys (sin write access)
> ssh -T git@github.com       # debe responder: Hi DiFardo/GRUPOASIULANDING!
> git clone git@github.com:DiFardo/GRUPOASIULANDING.git /home/canelito/apps/grupoasiu
> ```
>
> Con *deploy key* el `git pull` del paso 9 funciona sin más credenciales.

> **Si `su - USUARIO` responde "This account is currently not available"**, el usuario Hestia
> no tiene shell (`/usr/sbin/nologin`), y sin ella tampoco funciona el SFTP. Actívala en
> **Hestia → Usuarios (admin) → Editar → Acceso SSH → bash** o desde root:
>
> ```bash
> /usr/local/hestia/bin/v-change-user-shell canelito bash
> ```


> **Importante:** las variables de servidor se incorporan al bundle **en tiempo de build**
> (Vite sustituye `import.meta.env` al compilar). Deben existir en `.env` antes de
> `pnpm build`; si cambias una clave después, hay que volver a compilar y reiniciar PM2.

## 4. Compilar

```bash
cd /home/canelito/apps/grupoasiu
pnpm install --frozen-lockfile
pnpm build
ls dist/client dist/server/entry.mjs
```

Si el VPS tiene poca RAM y el build muere, crea swap (1–2 GB) o usa
`NODE_OPTIONS=--max-old-space-size=1024 pnpm build`.

## 5. Publicar los archivos estáticos

```bash
rsync -a --delete dist/client/ /home/canelito/web/grupoasiu.com/public_html/
```

## 6. Arrancar el servidor Node con PM2

```bash
cd /home/canelito/apps/grupoasiu
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup systemd -u canelito --hp /home/canelito
# ejecuta el comando sudo que imprime el paso anterior
```

Comprobación directa (sin pasar por nginx):

```bash
curl -sI http://127.0.0.1:4321/ | head -1        # HTTP/1.1 200 OK
pm2 logs grupoasiu --lines 20
```

`ecosystem.config.cjs` escucha en `127.0.0.1:4321`, así que Node no queda expuesto a Internet.

## 7. Proxy de `/api` en nginx

Hestia incluye automáticamente los archivos `nginx.conf_*` y `nginx.ssl.conf_*` de
`/home/USUARIO/conf/web/DOMINIO/` dentro del `server {}` del dominio. Crea el archivo de HTTPS:

```bash
nano /home/canelito/conf/web/grupoasiu.com/nginx.ssl.conf_api
```

```nginx
# /api/*  →  Astro (Node) en PM2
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
```

Ese nombre (`nginx.ssl.conf_…`) es el que se incluye en el bloque SSL; si necesitas
el mismo comportamiento por HTTP usa `nginx.conf_api` (normalmente no hace falta,
porque *Forzar HTTPS* redirige todo).

Valida y recarga:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

## 8. Verificación final

```bash
curl -sI https://grupoasiu.com/ | head -1
curl -s -X POST https://grupoasiu.com/api/contacto \
     -H 'Content-Type: application/json' -d '{}'
# esperado: HTTP 400 con {"success":false,"mensaje":"Completa tu nombre, correo y mensaje."}
```

Si la página carga pero `/api/*` devuelve 404, revisa `pm2 status`, que el archivo esté en
`conf/web/.../nginx.ssl.conf_api` y `sudo tail -f /var/log/nginx/domains/grupoasiu.com.error.log`.

Pendiente en paneles externos:

- Stripe → Webhooks: endpoint `https://grupoasiu.com/api/webhooks/stripe` (evento `checkout.session.completed`).
- Cloudflare Turnstile: añade `grupoasiu.com` a los dominios permitidos del widget.

## 9. Actualizaciones

```bash
su - canelito
cd /home/canelito/apps/grupoasiu
git pull
pnpm install --frozen-lockfile
pnpm build
rsync -a --delete dist/client/ /home/canelito/web/grupoasiu.com/public_html/
pm2 restart grupoasiu --update-env
```

## 10. Alternativa: que Node sirva todo el dominio

Si prefieres que Node atienda también las páginas (por ejemplo para añadir rutas
dinámicas), crea una plantilla de proxy en Hestia y asígnala al dominio:

```bash
sudo nano /usr/local/hestia/data/templates/web/nginx/nodejs.tpl
```

```nginx
server {
    listen      %ip%:%proxy_port%;
    server_name %domain_idn% %alias_idn%;
    error_log   /var/log/%web_system%/domains/%domain%.error.log error;

    include %home%/%user%/conf/web/%domain%/nginx.forcessl.conf*;

    location / {
        proxy_pass http://127.0.0.1:4321;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Connection "";
    }

    include %home%/%user%/conf/web/%domain%/nginx.conf_*;
}
```

Duplica el mismo archivo como `nodejs.stpl` cambiando `%proxy_port%` por
`%proxy_ssl_port%`, añadiendo `ssl` y las directivas `ssl_certificate`/`ssl_certificate_key`
(igual que en `default.stpl`). Después:

```bash
sudo v-change-web-domain-proxy-tpl canelito grupoasiu.com nodejs
```

Con esta variante el paso 5 (`rsync` de `dist/client`) no es necesario: la app se sirve
completa desde `/home/canelito/apps/grupoasiu/dist/client`.
