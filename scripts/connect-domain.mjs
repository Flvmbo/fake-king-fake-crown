#!/usr/bin/env node
// Points the domain (Spaceship DNS) at the Fly app and asks Fly for its HTTPS certificates.
//
//   SPACESHIP_API_KEY=... SPACESHIP_API_SECRET=... node scripts/connect-domain.mjs           # show the plan
//   SPACESHIP_API_KEY=... SPACESHIP_API_SECRET=... node scripts/connect-domain.mjs --apply   # do it
//
// Needs: the Fly CLI, logged in, with the app already launched; a Spaceship API key (API
// Manager, https://www.spaceship.com/application/api-manager/) with the dnsrecords:read and
// dnsrecords:write scopes. Name the app and domain with --app my-app --domain example.com, or
// with FLY_APP and SITE_URL in the environment (a local fly.toml works too). In GitHub, the
// "Connect domain" workflow runs this with the repository's variables and secrets.
//
// Optional: GOOGLE_SITE_VERIFICATION=abc123 adds the TXT record Google Search Console asks for
// (give the part after "google-site-verification=").
//
// Records it sets, replacing other A, AAAA, CNAME and ALIAS records at the root and www:
//   @    A      the app's IPv4 address
//   @    AAAA   the app's IPv6 address
//   www  CNAME  <app>.fly.dev

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const API = 'https://spaceship.dev/api/v1';
const TTL = 3600;

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

// ---------- What to point where ----------

// From the flags, else the environment (FLY_APP, SITE_URL), else a local fly.toml.
let flyToml = '';
try {
  flyToml = readFileSync(new URL('../fly.toml', import.meta.url), 'utf8');
} catch {
  // No fly.toml here (it isn't kept in the repo): the flags or environment must say.
}
const app = option('app') ?? process.env.FLY_APP ?? flyToml.match(/^app\s*=\s*"([^"]+)"/m)?.[1];
const siteUrl = process.env.SITE_URL ?? flyToml.match(/^\s*SITE_URL\s*=\s*"([^"]+)"/m)?.[1];
const domain = option('domain') ?? (siteUrl && new URL(siteUrl).hostname);
if (!app || !domain) fail('Name the app and domain: pass --app and --domain.');

const key = process.env.SPACESHIP_API_KEY;
const secret = process.env.SPACESHIP_API_SECRET;
if (!key || !secret) fail('Set SPACESHIP_API_KEY and SPACESHIP_API_SECRET.');

function fly(...flyArgs) {
  try {
    return execFileSync('fly', [...flyArgs, '--app', app], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e) {
    if (e.code === 'ENOENT')
      fail('The Fly CLI (fly) is not installed: https://fly.io/docs/flyctl/install/');
    throw Object.assign(new Error(String(e.stderr || e.message).trim()), {
      stderr: String(e.stderr ?? ''),
    });
  }
}

// Fly's JSON uses Address/Type; accept either case in case that changes.
const ips = JSON.parse(fly('ips', 'list', '--json')).map((ip) => ({
  address: ip.Address ?? ip.address,
  type: String(ip.Type ?? ip.type ?? '').toLowerCase(),
}));
const v4 =
  ips.find((ip) => ip.type === 'v4')?.address ?? ips.find((ip) => ip.type.includes('v4'))?.address;
const v6 = ips.find((ip) => ip.type === 'v6')?.address;
if (!v4 || !v6) {
  fail(
    `The app ${app} needs an IPv4 and an IPv6 address (found: ${ips.map((ip) => `${ip.type} ${ip.address}`).join(', ') || 'none'}).\n` +
      'Deploy it first (fly deploy), or run: fly ips allocate-v6 && fly ips allocate-v4 --shared',
  );
}

const wanted = [
  { type: 'A', name: '@', address: v4, ttl: TTL },
  { type: 'AAAA', name: '@', address: v6, ttl: TTL },
  { type: 'CNAME', name: 'www', cname: `${app}.fly.dev`, ttl: TTL },
];
const verification = process.env.GOOGLE_SITE_VERIFICATION?.trim().replace(
  /^google-site-verification=/,
  '',
);
if (verification) {
  wanted.push({
    type: 'TXT',
    name: '@',
    value: `google-site-verification=${verification}`,
    ttl: TTL,
  });
}

// ---------- Spaceship ----------

async function spaceship(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'X-API-Key': key, 'X-API-Secret': secret, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    let detail = text;
    try {
      detail = JSON.parse(text).detail ?? text;
    } catch {
      // Not JSON: show the text as it is.
    }
    fail(`Spaceship ${method} ${path}: ${res.status} ${detail}`);
  }
  return res.status === 204 ? null : res.json();
}

async function listRecords() {
  const all = [];
  for (let skip = 0; ; skip += 100) {
    const page = await spaceship('GET', `/dns/records/${domain}?take=100&skip=${skip}`);
    all.push(...page.items);
    if (all.length >= page.total || page.items.length === 0) return all;
  }
}

const target = (r) =>
  (r.address ?? r.cname ?? r.aliasName ?? r.value ?? '').toLowerCase().replace(/\.$/, '');
const same = (a, b) =>
  a.type === b.type && a.name.toLowerCase() === b.name.toLowerCase() && target(a) === target(b);
const show = (r) =>
  `${r.name.padEnd(5)} ${r.type.padEnd(6)} ${target(r)}${r.group?.type && r.group.type !== 'custom' ? `  (${r.group.type})` : ''}`;

const current = await listRecords();
const inTheWay = current.filter(
  (r) =>
    ['@', 'www'].includes(r.name.toLowerCase()) &&
    ['A', 'AAAA', 'CNAME', 'ALIAS'].includes(r.type) &&
    !wanted.some((w) => same(w, r)),
);
const toAdd = wanted.filter((w) => !current.some((r) => same(w, r)));

console.log(`Domain ${domain} -> Fly app ${app}\n`);
console.log('Remove:');
console.log(inTheWay.length ? inTheWay.map((r) => `  ${show(r)}`).join('\n') : '  nothing');
console.log('Add:');
console.log(toAdd.length ? toAdd.map((r) => `  ${show(r)}`).join('\n') : '  nothing (already set)');

if (inTheWay.some((r) => r.group?.type === 'product')) {
  console.log(
    '\nSome records belong to a Spaceship product (such as parking or forwarding). If removing them\n' +
      'fails, disconnect that product from the domain in Spaceship, then run this again.',
  );
}

if (!apply) {
  console.log('\nNothing changed. Run again with --apply to make these changes.');
  process.exit(0);
}

// ---------- Apply ----------

if (inTheWay.length) {
  // A delete item is the record itself: type, name and its value field.
  await spaceship(
    'DELETE',
    `/dns/records/${domain}`,
    inTheWay.map(({ ttl, group, ...record }) => record),
  );
}
if (toAdd.length) await spaceship('PUT', `/dns/records/${domain}`, { force: false, items: toAdd });
console.log('\nDNS records updated.');

for (const host of [domain, `www.${domain}`]) {
  try {
    fly('certs', 'add', host);
    console.log(`Asked Fly for a certificate for ${host}.`);
  } catch (e) {
    if (/already/i.test(e.message)) console.log(`Fly already has a certificate for ${host}.`);
    else fail(`fly certs add ${host}: ${e.message}`);
  }
}

console.log(
  `\nDNS can take a few minutes to an hour to spread. Then check:\n` +
    `  fly certs check ${domain} --app ${app}\n` +
    `  curl -I https://${domain}/health`,
);
