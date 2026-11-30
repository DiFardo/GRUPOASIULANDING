import type { APIRoute } from "astro";
import nodemailer from "nodemailer";

// Ruta renderizada en el servidor (función serverless)
export const prerender = false;

/**
 * Formulario de contacto de la landing de Grupo ASIU.
 *
 * 1. Valida el token de Cloudflare Turnstile (mismo flujo que el login de finalasiu).
 * 2. Envía el mensaje por SMTP (mismo esquema de variables que correo_helper.php).
 *
 * Variables de entorno (.env):
 *   PUBLIC_TURNSTILE_SITE_KEY   Site key del widget (pública)
 *   TURNSTILE_SECRET_KEY        Secret key para siteverify
 *   SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS
 *   SMTP_CRYPTO                 'ssl' (465) o 'tls' (587)
 *   SMTP_VERIFY_PEER_NAME       false = valida la CA pero no el hostname (relays como Brevo)
 *   MAIL_FROM_EMAIL / MAIL_FROM_NAME
 *   CONTACT_TO_EMAIL            Destinatario(s), separados por coma
 */

const env = import.meta.env;

const json = (data: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const isFalse = (v: unknown) =>
  ["false", "0", "no", "off"].includes(String(v ?? "").trim().toLowerCase());

async function verificarTurnstile(token: string, ip: string | undefined) {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!token) return { success: false, codes: ["missing-input-response"] };
  if (!secret) {
    console.error("Turnstile: falta TURNSTILE_SECRET_KEY en el .env");
    return { success: false, codes: ["missing-secret-key"] };
  }

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);

  try {
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body, signal: AbortSignal.timeout(10_000) },
    );
    const data = (await res.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };
    if (!data.success) {
      console.error("Turnstile: verificación fallida", data["error-codes"]);
    }
    return { success: !!data.success, codes: data["error-codes"] ?? [] };
  } catch (err) {
    console.error("Turnstile: error en la petición", err);
    return { success: false, codes: ["request-error"] };
  }
}

function crearTransporte() {
  const crypto = String(env.SMTP_CRYPTO ?? "").trim().toLowerCase();
  const port = Number(env.SMTP_PORT) || (crypto === "ssl" ? 465 : 587);

  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: crypto === "ssl" || crypto === "smtps",
    requireTLS: crypto === "tls" || crypto === "starttls",
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    tls: isFalse(env.SMTP_VERIFY_PEER_NAME)
      ? // Valida la cadena del certificado pero no el hostname (Brevo)
        { rejectUnauthorized: true, checkServerIdentity: () => undefined }
      : undefined,
  });
}

function plantillaHtml(d: {
  nombre: string;
  correo: string;
  telefono: string;
  empresa: string;
  mensaje: string;
}) {
  const fila = (label: string, valor: string) =>
    `<tr>` +
    `<td style="padding:8px 10px;border:1px solid #d9e1e8;background:#eef2f5;font-weight:bold;width:160px;">${label}</td>` +
    `<td style="padding:8px 10px;border:1px solid #d9e1e8;">${valor || "—"}</td>` +
    `</tr>`;

  const fecha = new Date().toLocaleString("es-PE", { timeZone: "America/Lima" });

  return (
    `<div style="font-family:Arial,sans-serif;color:#263238;max-width:850px;margin:auto;">` +
    `<div style="background:#263238;color:#fff;padding:18px 24px;">` +
    `<strong style="font-size:18px;">NUEVO MENSAJE DE CONTACTO</strong><br><span>Grupo ASIU · Sitio web</span></div>` +
    `<div style="padding:20px 24px;background:#f7f9fb;">` +
    `<p>Se recibió un nuevo mensaje desde el formulario de contacto de la web:</p>` +
    `<table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">` +
    fila("Nombre", esc(d.nombre)) +
    fila("Correo", `<a href="mailto:${esc(d.correo)}">${esc(d.correo)}</a>`) +
    fila("Teléfono", esc(d.telefono)) +
    fila("Empresa de interés", esc(d.empresa)) +
    fila("Fecha", esc(fecha)) +
    `</table>` +
    `<p style="font-weight:bold;margin-bottom:6px;">Mensaje:</p>` +
    `<div style="padding:12px 14px;border:1px solid #d9e1e8;background:#fff;">${esc(d.mensaje).replace(/\r?\n/g, "<br>")}</div>` +
    `<p style="font-size:12px;color:#78909c;margin-top:16px;">Puede responder directamente a este correo para contestar a ${esc(d.nombre)}.</p>` +
    `</div></div>`
  );
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  let body: Record<string, unknown> = {};
  try {
    const ct = request.headers.get("content-type") ?? "";
    body = ct.includes("application/json")
      ? await request.json()
      : Object.fromEntries((await request.formData()).entries());
  } catch {
    return json({ success: false, mensaje: "Solicitud inválida." }, 400);
  }

  const str = (k: string, max: number) =>
    String(body[k] ?? "").trim().slice(0, max);

  const nombre = str("nombre", 120);
  const correo = str("correo", 160);
  const telefono = str("telefono", 40);
  const empresa = str("empresa", 120);
  const mensaje = str("mensaje", 5000);
  const token = str("cf-turnstile-response", 4096);
  const honeypot = str("website", 200);

  // Honeypot: los bots suelen llenar este campo oculto
  if (honeypot) return json({ success: true, mensaje: "Mensaje enviado." });

  if (!nombre || !correo || !mensaje) {
    return json(
      { success: false, mensaje: "Completa tu nombre, correo y mensaje." },
      400,
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    return json({ success: false, mensaje: "El correo ingresado no es válido." }, 400);
  }

  // Verificar Turnstile
  let ip: string | undefined;
  try {
    ip = request.headers.get("cf-connecting-ip") ?? clientAddress;
  } catch {
    ip = undefined;
  }
  const turnstile = await verificarTurnstile(token, ip);
  if (!turnstile.success) {
    return json(
      {
        success: false,
        mensaje: "Error de verificación de seguridad. Inténtelo de nuevo.",
      },
      403,
    );
  }

  if (!env.SMTP_HOST || !env.SMTP_USER) {
    console.error("Contacto: faltan SMTP_HOST / SMTP_USER en el .env");
    return json({ success: false, mensaje: "No se pudo enviar el mensaje." }, 500);
  }

  const fromEmail = String(env.MAIL_FROM_EMAIL ?? "").trim();
  const fromName = String(env.MAIL_FROM_NAME ?? "").trim() || "Grupo ASIU Web";
  const destinatarios = String(env.CONTACT_TO_EMAIL || fromEmail)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!fromEmail || destinatarios.length === 0) {
    console.error("Contacto: faltan MAIL_FROM_EMAIL / CONTACT_TO_EMAIL en el .env");
    return json({ success: false, mensaje: "No se pudo enviar el mensaje." }, 500);
  }

  const html = plantillaHtml({ nombre, correo, telefono, empresa, mensaje });
  const texto =
    `NUEVO MENSAJE DE CONTACTO - Grupo ASIU\n\n` +
    `Nombre: ${nombre}\nCorreo: ${correo}\nTeléfono: ${telefono || "—"}\n` +
    `Empresa de interés: ${empresa || "—"}\n\nMensaje:\n${mensaje}\n`;

  try {
    await crearTransporte().sendMail({
      from: { name: fromName, address: fromEmail },
      to: destinatarios,
      replyTo: { name: nombre, address: correo },
      subject: `CONTACTO WEB - ${nombre}${empresa ? ` - ${empresa}` : ""}`,
      html,
      text: texto,
    });
    return json({
      success: true,
      mensaje: "¡Mensaje enviado! Nos pondremos en contacto contigo pronto.",
    });
  } catch (err) {
    console.error("Contacto: error al enviar el correo", err);
    return json(
      {
        success: false,
        mensaje: "No se pudo enviar el mensaje. Inténtalo nuevamente más tarde.",
      },
      500,
    );
  }
};
