import env from '../config/env';
import type { GroupInvitation } from '../models/Group';

const publicFrontendUrl = 'https://sprinthubs.netlify.app/';

function invitationFrontendUrl() {
  const site = new URL(env.frontendUrl ?? publicFrontendUrl);
  const isLocal = /^(localhost\.?|127\..+|0\.0\.0\.0|\[::1\])$/.test(site.hostname) ||
    site.hostname.endsWith('.localhost');
  return isLocal ? new URL(publicFrontendUrl) : site;
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function groupInvitationEmail(groupId: string, groupName: string, invitation: GroupInvitation, token: string) {
  const site = invitationFrontendUrl();

  const id = invitation._id.toString();
  const link = (action: 'accept' | 'decline') => {
    const query = new URLSearchParams({
      groupId, token, action,
      invitation: JSON.stringify([id, invitation.email, false]),
    });
    site.hash = `/group-invitation?${query}`;
    return site.href;
  };
  const acceptUrl = link('accept');
  const declineUrl = link('decline');
  const role = invitation.role === 'admin' ? 'Administrador' : 'Colaborador';

  return {
    email: invitation.email,
    requestId: id,
    subject: 'Tienes una invitación a un grupo de SprintHub',
    text: `Te invitaron a unirte a ${groupName} con el rol de ${role}.\n\nAceptar: ${acceptUrl}\nRechazar: ${declineUrl}\n\nLa invitación vence en 7 días.`,
    html: `<!doctype html>
<html lang="es"><body style="margin:0;background:#f1f5f9;color:#0f172a;font-family:Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:16px;border:1px solid #cbd5e1">
      <tr><td style="padding:24px 28px;background:#0f172a;color:#fff;border-radius:15px 15px 0 0;font-size:22px;font-weight:bold">SprintHub</td></tr>
      <tr><td style="padding:28px">
        <h1 style="margin:0 0 16px;font-size:24px">Invitación a un grupo</h1>
        <p style="line-height:1.6">Te invitaron a unirte a <strong>${escapeHtml(groupName)}</strong> con el rol de <strong>${role}</strong>.</p>
        <div style="margin:24px 0">
          <a href="${escapeHtml(acceptUrl)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 16px;background:#2563eb;color:#fff;border-radius:8px;text-decoration:none">Aceptar invitación</a>
          <a href="${escapeHtml(declineUrl)}" style="display:inline-block;margin-bottom:8px;padding:12px 16px;background:#f1f5f9;color:#0f172a;border-radius:8px;text-decoration:none">Rechazar invitación</a>
        </div>
        <p style="color:#475569">La invitación vence en 7 días.</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`,
  };
}
