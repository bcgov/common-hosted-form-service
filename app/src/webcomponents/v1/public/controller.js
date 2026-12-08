const { randomBytes } = require('node:crypto');
const Problem = require('api-problem');

const fileService = require('../../../forms/file/service');
const service = require('../../../forms/form/service');
const turnstileService = require('../../../forms/form/turnstile/service');
const webcomponentSettingsService = require('../../../forms/form/webcomponentSettings/service');
const { formSchemaResponse, submitResponse } = require('../../common/responses');

const serializeForScript = (value) => JSON.stringify(value).replaceAll('<', String.raw`\u003c`);

async function resolveAllowedEmbedOrigin(formId, rawOrigin) {
  const origin = webcomponentSettingsService.normalizeOrigin(rawOrigin);
  const allowedOrigins = origin ? await webcomponentSettingsService.readAllowedOrigins(formId) : [];
  if (!allowedOrigins.includes(origin)) {
    throw new Problem(403, { detail: 'This website is not allowed to embed this form.' });
  }
  return { origin, allowedOrigins };
}

function buildTurnstileGateHtml({ nonce, formId, origin, siteKey, verifyUrl, required, unavailable = false }) {
  const payload = serializeForScript({ formId, origin, siteKey, verifyUrl, required, unavailable });
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Verification</title>
<style nonce="${nonce}">
body{margin:0;padding:16px;font-family:system-ui,-apple-system,sans-serif;color:#1a1a1a;background:#fff}
.card{max-width:480px;margin:0 auto;padding:16px;border:1px solid #d9d9d9;border-radius:4px}
h1{margin:0 0 8px;font-size:1.125rem}
p{margin:0 0 12px;font-size:.95rem}
.status{font-size:.9rem;color:#4a4a4a;margin:8px 0}
.error{color:#a12622;background:#f4e1e2;padding:8px 12px;border-radius:4px;margin:8px 0;font-size:.9rem}
.actions{display:flex;gap:8px;margin-top:8px}
button{padding:8px 16px;border:0;border-radius:4px;background:#003366;color:#fff;cursor:pointer;font-size:.9rem}
button.secondary{background:#fff;color:#003366;border:1px solid #003366}
[hidden]{display:none!important}
</style>
</head>
<body>
<div class="card">
<h1>Verify before continuing</h1>
<p>Complete the verification to continue to the form.</p>
<div id="widget"></div>
<div id="status" class="status" role="status">Loading verification...</div>
<div id="error" class="error" role="alert" hidden>Verification is unavailable or could not be completed. Try again.</div>
<div class="actions">
<button id="retry" type="button" hidden>Try again</button>
<button id="cancel" type="button" class="secondary" hidden>Cancel</button>
</div>
</div>
<script nonce="${nonce}">
(function(){
var cfg=${payload};
var widgetEl=document.getElementById('widget');
var statusEl=document.getElementById('status');
var errorEl=document.getElementById('error');
var retryBtn=document.getElementById('retry');
var cancelBtn=document.getElementById('cancel');
var widgetId;
var loadAttempt=0;
function notify(type,extra){
  if(window.parent&&window.parent!==window){
    window.parent.postMessage(Object.assign({type:type,formId:cfg.formId},extra||{}),cfg.origin);
  }
}
notify('chefs-turnstile:ready');
if(!cfg.required){
  statusEl.hidden=true;
  notify('chefs-turnstile:verified',{proof:null});
  return;
}
function removeWidget(){
  if(widgetId!==undefined&&window.turnstile){window.turnstile.remove(widgetId);widgetId=undefined;}
}
function showError(allowRetry){
  removeWidget();
  statusEl.hidden=true;
  errorEl.hidden=false;
  retryBtn.hidden=allowRetry===false;
  cancelBtn.hidden=false;
}
cancelBtn.addEventListener('click',function(){
  removeWidget();
  notify('chefs-turnstile:cancelled');
});
if(cfg.unavailable||!cfg.siteKey){
  showError(false);
  return;
}
function submitToken(token){
  statusEl.textContent='Verifying...';
  statusEl.hidden=false;
  errorEl.hidden=true;
  retryBtn.hidden=true;
  cancelBtn.hidden=true;
  fetch(cfg.verifyUrl,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({token:token,origin:cfg.origin})
  }).then(function(res){
    if(!res.ok)throw new Error('Verification failed');
    return res.json();
  }).then(function(data){
    if(!data||!data.verified)throw new Error('Verification failed');
    statusEl.hidden=true;
    notify('chefs-turnstile:verified',{proof:data.proof||null});
  }).catch(function(){showError(true);});
}
function renderWidget(){
  removeWidget();
  statusEl.textContent='Loading verification...';
  statusEl.hidden=false;
  errorEl.hidden=true;
  retryBtn.hidden=true;
  cancelBtn.hidden=true;
  if(!window.turnstile){showError(true);return;}
  statusEl.hidden=true;
  widgetId=window.turnstile.render(widgetEl,{
    sitekey:cfg.siteKey,
    theme:'light',
    action:'chefs_submit',
    cData:cfg.formId.toLowerCase(),
    callback:submitToken,
    'error-callback':function(){showError(true);},
    'expired-callback':function(){showError(true);},
    'timeout-callback':function(){showError(true);},
    'response-field':false,
    size:'flexible'
  });
}
retryBtn.addEventListener('click',function(){
  if(window.turnstile){renderWidget();return;}
  loadScript();
});
function loadScript(){
  var attempt=++loadAttempt;
  statusEl.textContent='Loading verification...';
  statusEl.hidden=false;
  errorEl.hidden=true;
  retryBtn.hidden=true;
  cancelBtn.hidden=true;
  var existing=document.querySelector('script[data-turnstile]');
  if(existing){existing.onload=null;existing.onerror=null;existing.remove();}
  var s=document.createElement('script');
  s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  s.async=true;
  s.setAttribute('data-turnstile','1');
  var timer=setTimeout(function(){
    if(attempt!==loadAttempt)return;
    s.onload=null;
    s.onerror=null;
    showError(true);
  },15000);
  s.onerror=function(){
    if(attempt!==loadAttempt)return;
    clearTimeout(timer);
    showError(true);
  };
  s.onload=function(){
    if(attempt!==loadAttempt)return;
    clearTimeout(timer);
    renderWidget();
  };
  document.head.appendChild(s);
}
loadScript();
})();
</script>
</body>
</html>`;
}

module.exports = {
  /**
   * CHEFS-hosted Turnstile gate document framed by the anonymous web component.
   * Runs the widget on the CHEFS origin and posts a signed origin-bound proof to the parent.
   */
  renderTurnstileGate: async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
      const form = req.securityContext.resource.form;
      const { origin, allowedOrigins } = await resolveAllowedEmbedOrigin(form.id, req.query.origin);
      const required = await turnstileService.requiresVerification(form);
      let siteKey = null;
      let unavailable = false;
      if (required) {
        try {
          siteKey = turnstileService.readSiteKey();
        } catch {
          unavailable = true;
        }
      }
      const nonce = randomBytes(16).toString('base64');
      const verifyUrl = `${req.baseUrl}/${form.id}/turnstile`;
      res.set(
        'Content-Security-Policy',
        [
          "default-src 'none'",
          `script-src 'nonce-${nonce}' https://challenges.cloudflare.com`,
          'frame-src https://challenges.cloudflare.com',
          "connect-src 'self'",
          `style-src 'nonce-${nonce}' 'unsafe-inline'`,
          `frame-ancestors 'self' ${allowedOrigins.join(' ')}`,
        ].join('; ')
      );
      res
        .status(200)
        .type('html')
        .send(buildTurnstileGateHtml({ nonce, formId: form.id, origin, siteKey, verifyUrl, required, unavailable }));
    } catch (error) {
      next(error);
    }
  },

  /**
   * Verifies a Cloudflare Turnstile token from the CHEFS-hosted gate and returns
   * a short-lived proof bound to the form and approved embed origin.
   */
  verifyTurnstile: async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      const form = req.securityContext.resource.form;
      const { origin } = await resolveAllowedEmbedOrigin(form.id, req.body?.origin);
      const response = await turnstileService.verifyPublicEmbedChallenge(req, form, origin);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Form schema for an anonymous embed, same response as the keyed endpoint.
   * Query parameters are not passed through, so only the active published form is read.
   */
  readFormSchema: async (req, res, next) => {
    try {
      // runtime-auth has loaded the active published form from the path
      res.status(200).json(formSchemaResponse(req.securityContext.resource.form));
    } catch (error) {
      next(error);
    }
  },

  /**
   * Anonymous submission from a Public form embedded on an allowed origin
   */
  createSubmission: async (req, res, next) => {
    try {
      const submissionData = req.body?.submission?.data;
      if (!submissionData || typeof submissionData !== 'object' || Array.isArray(submissionData)) {
        throw new Problem(400, { detail: `'submission.data' is required.` });
      }

      const version = req.securityContext.resource.form.versions?.[0];
      if (!version) {
        throw new Problem(400, { detail: 'No published version found for this form.' });
      }

      // Only the submission is taken from the request, and anonymous submissions are always final
      const { metadata } = req.body.submission;
      const data = { submission: metadata === undefined ? { data: submissionData } : { data: submissionData, metadata }, draft: false };

      // A file the submission references must be one uploaded here for this form and not yet submitted
      const options = { ownUploadsOnly: true };
      if (req.turnstileProof) options.turnstileProof = req.turnstileProof;
      const submission = await service.createSubmission(version.id, data, req.currentUser, options);
      res.status(201).json(submitResponse(submission));
    } catch (error) {
      next(error);
    }
  },

  /**
   * Removes an anonymous upload for the form in the path that is not yet part of a submission
   */
  deleteFile: async (req, res, next) => {
    try {
      await fileService.deleteUnsubmittedUpload(req.params.fileId, req.securityContext.resource.form.id);
      res.sendStatus(202);
    } catch (error) {
      next(error);
    }
  },
};
