// Fingerprint unlock, with the browser's own test fingerprint sensor.
const { open } = require('./harness');
module.exports = async ok => {
  const a = await open(), p = a.page, cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } });
  await p.evaluate(async () => { await PftVault.setPin('739154', { data: collectAppData(), headRev: pftDrive.headRev, dirty: false }); await PftLock.openSettings(); });
  await p.click('button:has-text("Use fingerprint too")'); ok(/Type your PIN/.test(await p.innerText('#secError')), 'adding a fingerprint asks for the PIN'); await p.fill('#secPinNow', '739154'); await p.click('button:has-text("Use fingerprint too")');
  await p.waitForFunction(() => PftVault.hasBio(), null, { timeout: 15000 }); ok(true, 'a fingerprint can be added');
  await p.evaluate(() => { closeModal('securityModal'); pftDrive.dirty = false; }); await p.reload(); await p.waitForFunction(() => document.readyState === 'complete' && !document.body.classList.contains('is-locked') && pftDrive.ready, null, { timeout: 15000 }); ok(await p.evaluate(() => transactions.length > 500), 'the fingerprint opens the app');
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false }); await p.reload(); await p.waitForFunction(() => document.readyState === 'complete' && !document.getElementById('gate-lock').classList.contains('hidden')); await p.waitForTimeout(1500); ok(await p.evaluate(() => !PftVault.isOpen() && document.body.classList.contains('is-locked')), 'a finger that is not yours opens nothing');
  await p.fill('#lockPin', '739154'); await p.click('#lockBtn'); await p.waitForFunction(() => !document.body.classList.contains('is-locked'), null, { timeout: 15000 }); ok(true, 'the PIN still works'); await a.close();
};
