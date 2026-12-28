#!/usr/bin/env node
/**
 * Vitruve PPA — Command-Line Interface (CLI)
 *
 * Exemples :
 *   node server/vitruve-cli.mjs country FRA --ref EUR
 *   node server/vitruve-cli.mjs rank --ref EUR --min-gain 50 --crs hors-crs
 *   node server/vitruve-cli.mjs macro --regime recession
 *   node server/vitruve-cli.mjs dts --sort ratio_asc --limit 15
 *   node server/vitruve-cli.mjs market
 *   node server/vitruve-cli.mjs obsidian JPN --ref EUR [--vault "C:\Chemin\Coffre"]
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJECT_ROOT,
  buildObsidianMarkdown,
  getCbdcStatusList,
  getCountryProfile,
  getGlobalTaxList,
  getLiveDataset,
  getMacroRegimes,
  getPpaRanking,
  getSdrRanking,
  getVisasList,
} from './vitruve-data.mjs';

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else {
      pos.push(token);
    }
  }
  return { cmd: pos[0] ?? 'help', target: pos[1], flags };
}

function printHelp() {
  console.log(`Vitruve PPA CLI (v1.5.0) — Observatoire PPA, Macro & DTS temps réel

Commandes :
  country <CODE|NOM> [--ref EUR] [--amount 1000] [--json]
      Fiche complète d'un pays (PPA, régime, IPC, PIB trimestriel, DTS, dette, CRS/FATCA).

  rank [--ref EUR] [--amount 1000] [--min-gain 50] [--crs all|crs|hors-crs|neither] [--regime all|normal|recession|...] [--limit 15] [--json]
      Classement des devises par gain de pouvoir de vie (%).

  macro [--regime all|recession|stagflation|inflation|hyperinflation|deflation|normal] [--limit 25] [--json]
      Liste des pays selon leur régime économique en direct.

  dts [--sort holdings_desc|ratio_asc|ratio_desc] [--limit 15] [--json]
      Classement mondial des réserves DTS (FMI) et dettes publiques.

  market [--json]
      Cours temps réel Bitcoin, Or spot et DTS (XDR).

  tax [--system all|zero|territorial|remittance|worldwide|citizenship] [--foreign-free] [--json]
      Fiscalité expatriés : impôt local (IR, IS, TVA) et taxation des revenus internationaux.

  mnbc [--status all|launched|pilot|development|cancelled|research] [--scope all|retail|wholesale] [--json]
      Liste les pays avec MNBC (CBDC) lancée, pilote, date de sortie prévue ou interdite.

  visas [--passport FRA] [--category all|digital_nomad|retiree_passive|golden_investor|whv] [--short-stay all|visa_free|evisa_voa] [--foreign-free] [--ref EUR] [--limit 30] [--json]
      Liste les visas court séjour et longue durée (Digital Nomad, Rentier, Golden/CBI, PVT) croisés avec PPA & fiscalité.

  obsidian <CODE|NOM> [--ref EUR] [--amount 1000] [--vault "<dossier>"]
      Génère une note Markdown Obsidian (ou l'enregistre directement dans le coffre indiqué).

  update-check [--repo owner/repo] [--json]
      Affiche la version locale et vérifie si une release GitHub plus récente existe.
`);
}

async function main() {
  const { cmd, target, flags } = parseArgs(process.argv.slice(2));
  const asJson = Boolean(flags.json);

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  if (cmd === 'country') {
    if (!target) throw new Error('Indique un pays ou une devise (ex: vitruve country FRA)');
    const data = await getCountryProfile(target, flags.ref ?? 'EUR', Number(flags.amount ?? 1000));
    if (asJson) return console.log(JSON.stringify(data, null, 2));

    const { target: t, reference: r, ppaComparison: p, macro: m, taxTransparency: tax } = data;
    console.log(`\n${t.countryNameFr} (${t.currencyCode}) vs ${r.countryNameFr} (${r.currencyCode})`);
    console.log(`  Pouvoir de vie  : ${p.pouvoirDeViePct >= 0 ? '+' : ''}${p.pouvoirDeViePct}% (${p.amountRef} ${r.symbol} = ${p.equivalentInRef} ${r.symbol} de niveau de vie)`);
    console.log(`  Prix locaux     : ${p.relativePriceIndex} (Base 100 = ${r.currencyCode}) · CPL USD ${t.liveCplUsd}`);
    if (m) {
      console.log(`  Régime macro    : ${m.regime} | IPC ${m.inflationYoYPct ?? '—'}% (${m.inflationSource} ${m.inflationPeriod}) | PIB ${m.gdpGrowthPct ?? '—'}%`);
      if (m.quarterlyGdp?.length) {
        console.log(`  PIB trimestriel : ${m.quarterlyGdp.map((q) => `${q.period}: ${q.value >= 0 ? '+' : ''}${q.value}%`).join(' | ')} (${m.quarterlyGdpSource})`);
      }
      if (m.sdr) {
        console.log(`  Réserves DTS    : ${m.sdr.holdingsBn} Md / Alloc. ${m.sdr.allocationBn} Md (${m.sdr.ratioPct}% · ${m.sdr.status} · ${m.sdr.period})`);
      }
      if (m.publicDebtPctGdp !== null) {
        console.log(`  Dette publique  : ${m.publicDebtPctGdp}% du PIB (FMI ${m.publicDebtPeriod})`);
      }
    }
    console.log(`  CRS / FATCA     : ${tax.crsLabel} · ${tax.fatcaLabel}\n`);
    return;
  }

  if (cmd === 'rank') {
    const data = await getPpaRanking({
      ref: flags.ref ?? 'EUR',
      amount: Number(flags.amount ?? 1000),
      minGain: flags['min-gain'] !== undefined ? Number(flags['min-gain']) : null,
      crs: flags.crs ?? 'all',
      regime: flags.regime ?? 'all',
      scope: flags.scope ?? 'currencies',
      limit: Number(flags.limit ?? 15),
    });
    if (asJson) return console.log(JSON.stringify(data, null, 2));
    console.log(`\nClassement PPA vs ${data.reference} (${data.totalMatches} résultats) :`);
    data.items.forEach((it, idx) => {
      console.log(
        `${String(idx + 1).padStart(2)}. ${it.currencyCode} · ${it.countryNameFr.padEnd(20)} | ${it.pouvoirDeViePct >= 0 ? '+' : ''}${it.pouvoirDeViePct.toFixed(1)}% | ${it.regime.padEnd(14)} | ${it.crs}`,
      );
    });
    console.log('');
    return;
  }

  if (cmd === 'macro') {
    const data = await getMacroRegimes({
      regime: flags.regime ?? 'all',
      limit: Number(flags.limit ?? 25),
    });
    if (asJson) return console.log(JSON.stringify(data, null, 2));
    console.log(`\nRégimes macroéconomiques (filtre: ${data.filter} · ${data.totalMatches} pays) :`);
    console.log(`Distribution : ${JSON.stringify(data.distribution)}`);
    for (const it of data.items) {
      const qLast = it.quarterlyGdp?.length
        ? ` | ${it.quarterlyGdp[it.quarterlyGdp.length - 1].period}: ${it.quarterlyGdp[it.quarterlyGdp.length - 1].value}%`
        : '';
      console.log(
        `  ${it.countryCode} · ${it.countryNameFr.padEnd(20)} | ${it.regime.padEnd(14)} | IPC ${String(it.inflationYoYPct ?? '—').padStart(5)}% | PIB ${String(it.gdpGrowthPct ?? '—').padStart(5)}%${qLast}`,
      );
    }
    console.log('');
    return;
  }

  if (cmd === 'dts') {
    const data = await getSdrRanking({
      sort: flags.sort ?? 'holdings_desc',
      limit: Number(flags.limit ?? 15),
    });
    if (asJson) return console.log(JSON.stringify(data, null, 2));
    console.log(`\nRéserves DTS FMI (1 XDR = ${data.xdrRate.usd} $ / ${data.xdrRate.eur} €) · tri ${data.sort} :`);
    data.items.forEach((it, idx) => {
      console.log(
        `${String(idx + 1).padStart(2)}. ${it.countryCode} · ${it.countryNameFr.padEnd(20)} | ${String(it.sdrHoldingsBn).padStart(7)} Md DTS | Ratio ${String(it.sdrRatioPct ?? '—').padStart(5)}% (${it.status}) | Dette ${it.publicDebtPctGdp ?? '—'}% PIB`,
      );
    });
    console.log('');
    return;
  }

  if (cmd === 'market') {
    const ds = await getLiveDataset();
    if (asJson) return console.log(JSON.stringify(ds.market, null, 2));
    console.log(`\nMarchés temps réel (${ds.updatedAt}) :`);
    console.log(`  Bitcoin (BTC) : ${ds.market.btcUsd.toLocaleString('fr-FR')} $`);
    console.log(`  Or spot (XAU) : ${ds.market.goldUsd.toLocaleString('fr-FR')} $/oz`);
    console.log(`  DTS (1 XDR)   : ${ds.market.xdrUsd} $ (${ds.market.xdrEur} €)`);
    console.log(`  Sources live  : ${ds.liveSources.join(', ') || 'Instantané local'}\n`);
    return;
  }

  if (cmd === 'tax' || cmd === 'fiscalite') {
    const data = await getGlobalTaxList({
      system: flags.system ?? 'all',
      foreignFree: Boolean(flags['foreign-free']),
      limit: Number(flags.limit ?? 50),
    });
    if (asJson) return console.log(JSON.stringify(data, null, 2));
    console.log(`\nFiscalité mondiale & Expatriés (${data.totalMatches} pays) :`);
    for (const it of data.items) {
      console.log(
        `  ${it.countryCode} · ${it.countryNameFr.padEnd(18)} | ${it.system.padEnd(11)} | IR ${String(it.pitTopPct).padStart(4)}% | Étranger: ${it.foreignIncomeLabelFr}`,
      );
    }
    console.log('');
    return;
  }

  if (cmd === 'mnbc' || cmd === 'cbdc') {
    const data = await getCbdcStatusList({
      status: flags.status ?? 'all',
      scope: flags.scope ?? 'all',
      limit: Number(flags.limit ?? 50),
    });
    if (asJson) return console.log(JSON.stringify(data, null, 2));
    console.log(`\nSuivi MNBC / CBDC (${data.totalMatches} pays) :`);
    for (const it of data.items) {
      console.log(
        `  ${it.countryCode} · ${it.countryNameFr.padEnd(18)} | ${it.status.padEnd(11)} | ${it.targetBadge.padEnd(12)} | ${it.projectNameFr}`,
      );
    }
    console.log('');
    return;
  }

  if (cmd === 'visas' || cmd === 'visa') {
    const data = await getVisasList({
      passport: flags.passport ?? 'FRA',
      category: flags.category ?? 'all',
      shortStay: flags['short-stay'] ?? 'all',
      foreignTaxFree: Boolean(flags['foreign-free']),
      ref: flags.ref ?? 'EUR',
      limit: Number(flags.limit ?? 30),
    });
    if (asJson) return console.log(JSON.stringify(data, null, 2));
    console.log(`\nVisas & Résidence — Passeport ${data.passport} (${data.totalMatches} pays) :`);
    for (const it of data.items) {
      const progs = it.programs.map((p) => p.officialCode || p.nameFr).slice(0, 3).join(', ');
      console.log(
        `  ${it.countryCode} · ${it.countryNameFr.padEnd(18)} | ${(it.shortStay.labelFr || '').padEnd(22)} | PPA ${it.pouvoirDeViePct >= 0 ? '+' : ''}${it.pouvoirDeViePct}% | ${progs}`,
      );
    }
    console.log('');
    return;
  }

  if (cmd === 'obsidian') {
    if (!target) throw new Error('Indique un pays (ex: vitruve obsidian JPN --ref EUR)');
    const md = await buildObsidianMarkdown(target, flags.ref ?? 'EUR', Number(flags.amount ?? 1000));
    if (flags.vault && typeof flags.vault === 'string') {
      const safeName = `Vitruve - ${target.toUpperCase()} (${new Date().toISOString().slice(0, 10)}).md`;
      const outFile = path.join(flags.vault, safeName);
      fs.mkdirSync(path.dirname(outFile), { recursive: true });
      fs.writeFileSync(outFile, md, 'utf8');
      console.log(`Note Obsidian enregistrée : ${outFile}`);
    } else {
      console.log(md);
    }
    return;
  }

  if (cmd === 'update-check') {
    const manifest = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'public', 'version.json'), 'utf8'));
    const repo = typeof flags.repo === 'string' ? flags.repo : manifest.githubRepo;
    const out = {
      currentVersion: manifest.version,
      releasedAt: manifest.releasedAt,
      githubRepo: repo || null,
      updateAvailable: false,
      latestVersion: manifest.version,
    };
    if (repo) {
      const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { 'User-Agent': 'Vitruve-PPA-Updater/1.5', Accept: 'application/vnd.github+json' },
      });
      if (res.ok) {
        const rel = await res.json();
        const tag = String(rel.tag_name ?? '').replace(/^v/i, '');
        out.latestVersion = tag || manifest.version;
        out.updateAvailable = Boolean(tag && tag !== manifest.version);
        out.downloadUrl = rel.html_url ?? null;
      }
    }
    if (asJson) return console.log(JSON.stringify(out, null, 2));
    console.log(`Vitruve PPA v${out.currentVersion} (${out.releasedAt}) — dernière : v${out.latestVersion}`);
    return;
  }

  throw new Error(`Commande inconnue : "${cmd}". Utilise "vitruve help".`);
}

main().catch((err) => {
  console.error(`Erreur : ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
