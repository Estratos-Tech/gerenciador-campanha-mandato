const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validateFeedbackInput} = require('../lib/mandato-feedback-input');
const base = {name:' Pessoa ',email:'pessoa@example.test',phone:'+5511999999999',feedback:'Comentário',consentVersion:'feedback_v1',consent:true};
test('validates both form kinds and separates survey answer', () => {
  assert.equal(validateFeedbackInput('survey', {...base,answer:'Resposta'}).name, 'Pessoa');
  assert.equal(validateFeedbackInput('feedback', base).answer, null);
  assert.throws(() => validateFeedbackInput('survey', base), {code:'invalid-argument'});
  assert.throws(() => validateFeedbackInput('feedback', {...base,answer:'Resposta'}), {code:'invalid-argument'});
});
test('rejects missing contact, consent and unexpected purposes', () => {
  for (const patch of [{email:''},{phone:'123'}, {consent:false},{consentVersion:'v2'},{whatsappConsent:true},{feedback:' '}]) {
    assert.throws(() => validateFeedbackInput('feedback', {...base,...patch}), {code:'invalid-argument'});
  }
});
