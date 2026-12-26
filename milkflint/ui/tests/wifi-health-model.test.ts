import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyClientLink, explainWifiEvent, summarizeWifiHealth } from '@/features/wifi-health/model';

test('classifyClientLink separates strong, good, weak, and poor links', () => {
  const strong = classifyClientLink(-52, -92, 1200_000, 1200_000);
  assert.equal(strong.grade, 'strong');
  assert.equal(strong.snr, 40);

  const good = classifyClientLink(-66, -90, 400_000, 300_000);
  assert.equal(good.grade, 'good');

  const weak = classifyClientLink(-75, -90, 48_000, 36_000);
  assert.equal(weak.grade, 'weak');

  const poor = classifyClientLink(-84, -90, 12_000, 6_000);
  assert.equal(poor.grade, 'poor');
});

test('explainWifiEvent translates roaming, steering, disconnect, and radar lines', () => {
  const roam = explainWifiEvent('hostapd: phy1-ap0: STA aa:bb:cc:dd:ee:ff FT-AUTH complete');
  assert.equal(roam.kind, 'roaming');
  assert.equal(roam.mac, 'aa:bb:cc:dd:ee:ff');

  const steer = explainWifiEvent('usteer: BSS-TM request sent to 11:22:33:44:55:66');
  assert.equal(steer.kind, 'steering');

  const disc = explainWifiEvent('hostapd: phy1-ap0: AP-STA-DISCONNECTED aa:bb:cc:dd:ee:ff reason=4');
  assert.equal(disc.kind, 'disconnect');
  assert.match(disc.title, /idle timeout/);

  const radar = explainWifiEvent('hostapd: phy1-ap0: DFS-RADAR-DETECTED freq=5260');
  assert.equal(radar.kind, 'radar');
});

test('summarizeWifiHealth flags weak clients, failed radios, and missing 11k/v under usteer', () => {
  const summary = summarizeWifiHealth({
    radios: [{ radio: 'radio1', band: '5g', up: false, retryFailed: true }],
    assessments: [classifyClientLink(-83, -90, 12_000, 6_000)],
    ifaces: [
      { name: 'default_radio1', ssid: 'Milk', disabled: false, ieee80211r: true, ieee80211k: false, bss_transition: true },
    ],
    usteerRunning: true,
    wpadFull: true,
    events: [explainWifiEvent('hostapd: phy1-ap0: AP-STA-DISCONNECTED aa:bb:cc:dd:ee:ff')],
  });
  assert.equal(summary.status, 'degraded');
  assert.equal(summary.weakCount, 1);
  assert.equal(summary.disconnectCount, 1);
  assert.ok(summary.findings.some((f) => f.title.includes('failed to start')));
  assert.ok(summary.findings.some((f) => f.title.includes('802.11k and 802.11v')));
});

test('a wrong password is called that, not a failed roam', () => {
  const e = explainWifiEvent('hostapd: phy0.1-ap0: AP-STA-POSSIBLE-PSK-MISMATCH 11:22:33:44:55:66');
  assert.equal(e.kind, 'password');
  assert.equal(e.title, 'Wrong Wi-Fi password');
});

test('the lines of a real move from one access point to another', () => {
  const kind = (raw: string) => explainWifiEvent(raw).kind;
  assert.equal(
    kind(
      'user.info usteer: roaming station 02:00:00:00:02:00 to 02:00:00:00:03:00 (192.168.1.2#hostapd.phy3-ap0) disassociation timer 0, signal -89',
    ),
    'steering',
  );
  assert.equal(kind('daemon.notice hostapd: phy1-ap0: AP-STA-CONNECTED 02:00:00:00:02:00 auth_alg=ft'), 'roaming');
  assert.equal(kind('daemon.notice hostapd: phy1-ap0: AP-STA-CONNECTED 02:00:00:00:02:00 auth_alg=sae'), 'connect');
  assert.equal(kind('user.info usteer: Creating local node hostapd.phy0-ap0'), 'other');
  assert.equal(kind('user.info usteer: station 02:00:00:00:02:00 disconnected from node hostapd.phy1-ap0'), 'other');
});

test('a weak device that went quiet has moved or sleeps, and is no weak client', () => {
  assert.equal(classifyClientLink(-88, -92, 7000, 1000, 500).grade, 'poor');
  const quiet = classifyClientLink(-88, -92, 7000, 1000, 130_000);
  assert.equal(quiet.grade, 'unknown');
  assert.match(quiet.summary, /2 min/);
  assert.equal(classifyClientLink(-50, -92, 200_000, 200_000, 130_000).grade, 'strong');
});
