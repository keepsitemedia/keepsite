import { readForm, redirect, problem, field, checkCsrf, CSRF_REFUSED } from '../http.mjs';
import { store as defaultStore, SLUG } from '../store.mjs';
import {
  PAGE_TYPES, KINDS, emptyStudy, emptyRound, migrateStudy, openRound, touch, newKeywordId, normalizeQuery, splitList, draftFromQuestionnaire, mergeAnswers,
  validateCapture, findCaptureTargets, applyCapture, decodeCsv, parseVolumeCsv, applyVolume, applyNoVolume, pageList,
} from '../research.mjs';
import { renderResearchReport, reportName } from '../research-report.mjs';
import { renderResearchDocx, reportDocxName } from '../research-docx.mjs';

const KEYWORD_ID = /^k[a-z0-9]{8}$/;
const tab = (slug, extra = '') => `/office/clients/${slug}/?tab=research${extra}`;
const back = (slug, message) => redirect(tab(slug, `&error=${encodeURIComponent(message)}`));
const CAPTURE = '/office/research/capture/';

export async function research(request, ctx, s = defaultStore(), now = new Date()) {
  if (request.method !== 'POST') return problem(405, 'POST only');
  const data = await readForm(request);
  if (!data) return problem(400, 'expected a form');
  if (!checkCsrf(ctx, data)) return problem(403, CSRF_REFUSED);
  const op = field(data, 'op');

  // Capture arrives from the bookmarklet's tab, which knows no client yet.
  if (op === 'capture') return capture(data, s, now);

  const slug = field(data, 'slug');
  if (!SLUG.test(slug)) return problem(400, 'bad slug');
  const client = await s.clients.get(slug);
  if (!client) return problem(404, 'no such client');
  const study = migrateStudy((await s.research.get(slug)) ?? emptyStudy(slug, now), now);
  const round = openRound(study);
  const text = (name) => field(data, name).trim();
  // A form may name the round it was rendered from. Refusing a stale one is
  // the point: silently retargeting would edit this year's study while the
  // owner believed they were annotating last year's.
  const named = text('round');
  if (named && named !== round.id) return problem(400, 'that round is closed; open the current round to make changes');
  // Every op edits the open round; a closed round is the record of a finished
  // run and the guard above refuses writes naming one.
  const saveRound = async (next, extra = '') => {
    const rounds = study.rounds.slice();
    rounds[rounds.length - 1] = next;
    await s.research.put(slug, touch({ ...study, rounds }, now));
    return redirect(tab(slug, extra));
  };

  if (op === 'draft') {
    const drafted = draftFromQuestionnaire(mergeAnswers([await s.questionnaires.get(slug, 'build'), await s.questionnaires.get(slug, 'discovery')]));
    if (!drafted.keywords.length && !drafted.areas.length) return back(slug, 'no build or discovery questionnaire on file yet, so nothing to draft from');
    const have = new Set(round.keywords.map((k) => normalizeQuery(k.text)));
    const keywords = drafted.keywords.filter((k) => !have.has(normalizeQuery(k.text)));
    return saveRound({ ...round, keywords: [...round.keywords, ...keywords], areas: round.areas.length ? round.areas : drafted.areas });
  }
  if (op === 'add' || op === 'edit') {
    const kw = text('text');
    if (!kw) return back(slug, 'the keyword is empty');
    const id = op === 'add' ? newKeywordId() : field(data, 'id');
    if (round.keywords.some((k) => k.id !== id && normalizeQuery(k.text) === normalizeQuery(kw))) return back(slug, `"${kw}" is already in the list`);
    const row = { id, text: kw, cluster: text('cluster') || 'General', arm: text('arm'), source: op === 'add' ? 'manual' : undefined };
    if (op === 'add') return saveRound({ ...round, keywords: [...round.keywords, row] });
    const i = round.keywords.findIndex((k) => k.id === id);
    if (i < 0) return back(slug, 'no such keyword');
    const keywords = round.keywords.map((k, j) => (j === i ? { ...k, text: row.text, cluster: row.cluster, arm: row.arm } : k));
    return saveRound({ ...round, keywords });
  }
  if (op === 'remove') {
    const id = field(data, 'id');
    const serps = { ...round.serps }; delete serps[id];
    const pages = round.pages.map((p) => ({ ...p, keywords: p.keywords.filter((k) => k !== id) })).filter((p) => p.keywords.length);
    const volumeImport = round.volumeImport
      ? { ...round.volumeImport, unmatchedKeywords: round.volumeImport.unmatchedKeywords.filter((k) => k !== id) }
      : undefined;
    return saveRound({ ...round, keywords: round.keywords.filter((k) => k.id !== id), serps, pages, ...(volumeImport ? { volumeImport } : {}) });
  }
  if (op === 'areas') return saveRound({ ...round, areas: splitList(data.get('areas')), location: text('location') });
  if (op === 'volume') {
    const file = data.get('file');
    if (!(file instanceof File) || !file.size) return back(slug, 'choose a CSV to import');
    if (file.size > 2_000_000) return back(slug, 'that file is over 2 MB, which is far more than a keyword list');
    const csvText = decodeCsv(new Uint8Array(await file.arrayBuffer()));
    const { rows, error } = parseVolumeCsv(csvText);
    if (error) return back(slug, error);
    const source = /avg\. monthly searches|min search volume/i.test(csvText) ? 'planner' : 'csv';
    return saveRound(applyVolume(round, rows, now, source));
  }
  if (op === 'volume-none') {
    if (round.keywords.every((k) => k.volume)) return back(slug, 'every keyword already has a volume');
    return saveRound(applyNoVolume(round, now));
  }
  // Reads went with the pair ladder. A stale form is told so rather than
  // silently accepted into a field nothing reads.
  if (op === 'read') return problem(400, 'reads are no longer recorded; edit the page the pair belongs to instead');
  if (op === 'page') {
    const id = field(data, 'id');
    const kind = field(data, 'kind');
    if (!KINDS.includes(kind)) return back(slug, 'pick a page kind');
    // The shared form reader refuses a repeated field name, so a page of
    // checkboxes cannot all be named "keywords" (a stray hidden field with
    // that name would then look like an override of the clicked button).
    // Each checkbox instead carries the keyword's own id in its name; a
    // hand-built form may still post one comma-joined "keywords" field.
    const fromCheckboxes = [...data.keys()].filter((k) => k.startsWith('kw:')).map((k) => k.slice(3));
    const keywords = [...fromCheckboxes, ...field(data, 'keywords').split(',')].map((x) => x.trim()).filter((x) => round.keywords.some((k) => k.id === x));
    if (!keywords.length) return back(slug, 'a page needs at least one keyword');
    const title = text('title');
    if (!title) return back(slug, 'the page needs a title');
    const row = { id, title, kind, keywords: [...new Set(keywords)], note: text('note'), auto: false };
    // Claiming a keyword takes it away from any other edited row.
    const others = round.pages.filter((p) => p.id !== id && p.auto === false).map((p) => ({ ...p, keywords: p.keywords.filter((k) => !keywords.includes(k)) })).filter((p) => p.keywords.length);
    return saveRound({ ...round, pages: [...others, row] });
  }
  if (op === 'reset') {
    const id = field(data, 'id');
    return saveRound({ ...round, pages: round.pages.filter((p) => p.id !== id) });
  }
  if (op === 'type') {
    const keyword = field(data, 'keyword'); const rank = Number(field(data, 'rank')); const pageType = field(data, 'pageType');
    const serp = round.serps[keyword];
    if (!serp || !serp.results.some((r) => r.rank === rank)) return back(slug, 'no such result');
    if (!PAGE_TYPES.includes(pageType)) return back(slug, 'pick a page type');
    const results = serp.results.map((r) => (r.rank === rank ? { ...r, pageType, typeSource: 'manual' } : r));
    return saveRound({ ...round, serps: { ...round.serps, [keyword]: { ...serp, results } } });
  }
  if (op === 'round') {
    const closed = { ...round, closedAt: now.toISOString(), pages: pageList(round) };
    const next = {
      ...emptyRound(`r${study.rounds.length + 1}`, now),
      areas: [...round.areas],
      // The location travels with the areas: a new round searches the same
      // place as the one it re-runs, or its numbers cannot be compared.
      location: round.location ?? '',
      keywords: round.keywords.map((k) => ({ ...k })),
    };
    await s.research.put(slug, touch({ ...study, rounds: [...study.rounds.slice(0, -1), closed, next] }, now));
    return redirect(tab(slug));
  }
  if (op === 'round-discard') {
    if (study.rounds.length < 2) return problem(400, 'there is no earlier round to go back to');
    if (Object.keys(round.serps).length) return problem(400, 'this round has captures, so it cannot be discarded');
    const rounds = study.rounds.slice(0, -1);
    rounds[rounds.length - 1] = { ...rounds[rounds.length - 1], closedAt: null };
    await s.research.put(slug, touch({ ...study, rounds }, now));
    return redirect(tab(slug));
  }
  if (op === 'notes') return saveRound({ ...round, notes: { intro: text('intro'), closing: text('closing') } });
  if (op === 'report') {
    const by = ctx.admin?.email ?? null;
    const bytes = await renderResearchReport({ client, round, renderedAt: now });
    await s.documents.put(slug, reportName(now, round), new Uint8Array(bytes), { type: 'application/pdf', source: 'research', createdBy: by }, now);
    // The PDF is what a client is sent; the Word file is what the owner edits
    // first, so both are filed under the one name and neither is regenerated
    // from the other.
    const word = await renderResearchDocx({ client, round, renderedAt: now });
    await s.documents.put(slug, reportDocxName(now, round), word, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', source: 'research', createdBy: by }, now);
    const rounds = study.rounds.slice();
    rounds[rounds.length - 1] = { ...round, reportedAt: now.toISOString() };
    await s.research.put(slug, touch({ ...study, rounds }, now));
    return redirect(`/office/clients/${slug}/?tab=documents`);
  }
  return problem(400, 'unknown op');
}

async function capture(data, s, now) {
  const payload = String(data.get('payload') ?? '');
  const { value, errors } = validateCapture(payload);
  if (errors.length) return redirect(`${CAPTURE}?error=${encodeURIComponent(errors.join('; '))}`);
  const slug = field(data, 'slug');
  const keyword = field(data, 'keyword');
  let target;
  if (slug || keyword) {
    if (!SLUG.test(slug) || !KEYWORD_ID.test(keyword)) return redirect(`${CAPTURE}?error=${encodeURIComponent('pick a client and a keyword')}`);
    target = { slug, keywordId: keyword };
  } else {
    const studies = (await s.research.listAll()).map((doc) => migrateStudy(doc, now));
    const matches = findCaptureTargets(studies, value.q);
    // A redirect drops the fragment the bookmarklet arrived with, so the
    // capture travels back in the Location's own fragment for the picker.
    if (matches.length !== 1) return redirect(`${CAPTURE}?pick=1#${encodeURIComponent(JSON.stringify({ ...value, at: now.toISOString() }))}`);
    [target] = matches;
  }
  const found = await s.research.get(target.slug);
  const study = found && migrateStudy(found, now);
  if (!study || !openRound(study).keywords.some((k) => k.id === target.keywordId)) return redirect(`${CAPTURE}?error=${encodeURIComponent('that keyword is gone')}`);
  await s.research.put(target.slug, applyCapture(study, target.keywordId, value, now));
  return redirect(tab(target.slug, `&captured=${target.keywordId}`));
}
