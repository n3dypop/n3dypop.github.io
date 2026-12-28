/** The works on the chain, and the HTML they are written into at build time. */

import type { GemName } from './site/gems';

interface Text {
  ja: string;
  en: string;
}

export interface Work {
  /** Repository name; also the page anchor. */
  repo: string;
  /** Silver charm in public/silver. */
  figure: string;
  /** The stone it is set with. */
  gem: GemName;
  title: string;
  about: Text;
  /** What it is made of, in per cent, largest first. */
  made: [language: string, percent: number][];
  /** The hallmark when there is little code, and what follows it. */
  madeNote?: Text;
  madeMore?: Text;
  runsOn: Text;
  care?: Text;
  /** Has something to download under its releases. */
  released?: true;
}

const WORKS: Work[] = [
  {
    repo: 'pal-edit',
    figure: 'pal-edit',
    gem: 'rust',
    title: 'Pal Edit',
    about: {
      ja: 'Palworldのセーブデータを編集し、ゲームのデータも引けるアプリ。上書きの前に、元のファイルを必ずZIPで残します。',
      en: 'Edits Palworld saves and looks up the game’s data. The original files are always zipped before anything is written over them.',
    },
    made: [['Rust', 99.9], ['PowerShell', 0.1]],
    runsOn: { ja: 'Windows 10・11', en: 'Windows 10 and 11' },
    care: { ja: '非公式。ゲームを終了してから保存', en: 'Unofficial. Quit the game before saving' },
    released: true,
  },
  {
    repo: 'headroom',
    figure: 'headroom',
    gem: 'rust',
    title: 'Headroom',
    about: {
      ja: 'Claude Code、Codex、Geminiの利用枠があとどれだけあるかを、iPhoneのウィジェットで見られます。調べるために枠を使うことはありません。',
      en: 'Shows how much of your Claude Code, Codex and Gemini limits is left, in an iPhone widget. Checking never spends the quota.',
    },
    made: [['Rust', 48.9], ['TypeScript', 27.3], ['Swift', 14.2], ['JavaScript', 9.2], ['Shell', 0.2], ['PowerShell', 0.2]],
    runsOn: { ja: 'iPhone、Windows、macOS', en: 'iPhone, Windows and macOS' },
    care: { ja: '非公式。サーバーは自分のCloudflareに置く', en: 'Unofficial. The server runs in your own Cloudflare account' },
    released: true,
  },
  {
    repo: 'casebmc',
    figure: 'casebmc',
    gem: 'rust',
    title: 'casebmc',
    about: {
      ja: 'Raspberry Pi 5のケースを見守る常駐プログラム。ファン、有機ELの画面、LED、電源ボタン、UPSを受け持ちます。止まったときは、ファンが回る側に倒れます。',
      en: 'A daemon that looks after a Raspberry Pi 5 case: fans, OLED, LEDs, power button and UPS. If it stops, the case fans come on.',
    },
    made: [['Rust', 95.6], ['JavaScript', 2.1], ['Shell', 1.9], ['HTML', 0.4]],
    runsOn: { ja: 'Raspberry Pi 5（Pironman 5系）', en: 'Raspberry Pi 5 (Pironman 5 family)' },
    care: { ja: 'SunFounderとは関係のない独自の実装', en: 'Independent, not affiliated with SunFounder' },
    released: true,
  },
  {
    repo: 'casebmc-server',
    figure: 'casebmc-server',
    gem: 'rust',
    title: 'casebmc-server',
    about: {
      ja: '小さな自宅サーバーで動かすものを、systemdの上でまとめて世話します。調子はcasebmcの画面にも、ブラウザーのダッシュボードにも出ます。',
      en: 'Runs the stacks of a small home server through systemd. How they are doing shows on the casebmc display and on a dashboard in the browser.',
    },
    made: [['Rust', 73.2], ['JavaScript', 13.4], ['Shell', 7.4], ['HTML', 6.0]],
    runsOn: { ja: 'Debian 12以降、Raspberry Pi OS（arm64）', en: 'Debian 12 or newer, Raspberry Pi OS (arm64)' },
    released: true,
  },
  {
    repo: 'Matea',
    figure: 'matea',
    gem: 'rust',
    title: 'Matea',
    about: {
      ja: 'RustでターミナルのUIを作るためのフレームワーク。名前は抹茶から。型のついた状態とメッセージ、テーマ、部品を組み合わせて画面を作ります。',
      en: 'A framework for terminal interfaces in Rust, named after matcha. Screens are put together from typed state and messages, themes and reusable parts.',
    },
    made: [['Rust', 91.1], ['Python', 8.9]],
    runsOn: { ja: 'Linux、Windows、macOS', en: 'Linux, Windows and macOS' },
    care: { ja: '実験中。crateは未公開', en: 'An experiment. No crate published yet' },
  },
  {
    repo: 'CharArt.rs',
    figure: 'charart',
    gem: 'rust',
    title: 'CharArt.rs',
    about: {
      ja: '画像、GIF、動画を文字の絵に変えるコマンド。ASCII、点字、半角ブロックを使い分け、色つきでも出せます。設定の自動調整つき。',
      en: 'Turns images, GIFs and videos into character art: ASCII, Braille or half blocks, plain or in color. It can tune its own settings.',
    },
    made: [['Rust', 91.7], ['Python', 8.3]],
    runsOn: { ja: 'Rust 1.89以降', en: 'Rust 1.89 or later' },
    care: { ja: '動画にはFFmpegが必要', en: 'Videos need FFmpeg' },
  },
  {
    repo: 'cableloom',
    figure: 'cableloom',
    gem: 'cpp',
    title: 'Cableloom',
    about: {
      ja: 'Windowsの中に張る、仮想のオーディオケーブル。最大8本まで、それぞれが録音と再生の対になります。管理アプリはRust、ドライバーはC++です。',
      en: 'Virtual audio cables inside Windows, up to eight, each a playback and recording pair. The manager is in Rust, the driver in C++.',
    },
    made: [['C++', 60.8], ['Rust', 30.2], ['PowerShell', 6.7], ['CMake', 1.6], ['C', 0.7]],
    runsOn: { ja: 'Windows 10（2004）以降', en: 'Windows 10 version 2004 or later' },
    care: { ja: '実験中。ドライバーは未署名', en: 'An experiment. The driver is unsigned' },
  },
  {
    repo: 'repo-autopilot',
    figure: 'repo-autopilot',
    gem: 'javascript',
    title: 'repo-autopilot',
    about: {
      ja: 'リポジトリにAIの点検係をつける、GitHub Actionsのワークフロー集。Claude CodeとOpenAIのAPIが互いの仕事を確かめ、書き込みの前には機械的な検査が必ず入ります。',
      en: 'GitHub Actions workflows that give a repository an AI review team. Claude Code and the OpenAI API check each other, with mechanical gates before every write.',
    },
    made: [['JavaScript', 99.6], ['PowerShell', 0.4]],
    runsOn: { ja: 'GitHub Actions、Node.js 22', en: 'GitHub Actions, Node.js 22' },
  },
  {
    repo: 'CodexPulse',
    figure: 'codexpulse',
    gem: 'python',
    title: 'CodexPulse',
    about: {
      ja: 'Codexの使用状況をDiscordに知らせるボット。枠がいつ切れるかを見積もり、止まった作業は枠が戻ってから再開します。',
      en: 'A Discord bot that watches Codex usage, forecasts when the limits run out, and resumes tasks after a usage-limit stop.',
    },
    made: [['Python', 100]],
    runsOn: { ja: 'macOS', en: 'macOS' },
    care: { ja: '非公式。OpenAI、Discordとは無関係', en: 'Unofficial, unaffiliated with OpenAI or Discord' },
  },
  {
    repo: 'media-studio',
    figure: 'media-studio',
    gem: 'javascript',
    title: 'Media Studio',
    about: {
      ja: '手元のPCで動かす、画像などの制作環境。DeepSeek HarnessからComfyUIまでをつなぎ、入力と設定を残して、出力を見直しながら作り直せます。',
      en: 'A local media-production setup from DeepSeek Harness through to ComfyUI. Inputs and settings are kept, so results can be reviewed and reworked.',
    },
    made: [['JavaScript', 91.0], ['PowerShell', 7.1], ['Python', 0.9], ['Rust', 0.9], ['C#', 0.1]],
    runsOn: { ja: 'DeepSeek Harness、ComfyUI', en: 'DeepSeek Harness and ComfyUI' },
    care: { ja: 'モデルは付属しません', en: 'No models included' },
  },
  {
    repo: 'dsh-plugins',
    figure: 'dsh-plugins',
    gem: 'javascript',
    title: 'DSH Plugins',
    about: {
      ja: 'DeepSeek Harnessに足す4つの拡張。外観、画像の表示、セッションの整理、ホストの再起動を、本体を書き換えずに加えます。',
      en: 'Four extensions for DeepSeek Harness: appearance, image viewing, session management and host restart, without patching the app.',
    },
    made: [['JavaScript', 96.8], ['PowerShell', 3.2]],
    runsOn: { ja: 'DeepSeek Harness 0.2系', en: 'DeepSeek Harness 0.2' },
  },
  {
    repo: 'agent-combination-skills',
    figure: 'agent-combination',
    gem: 'documents',
    title: 'agent-combination',
    about: {
      ja: 'CodexやClaude Codeが同じプロジェクトで一緒に働くためのスキル。設計のすり合わせ、仕事の受け渡し、互いのレビューの進め方を決めておきます。',
      en: 'A skill for agents such as Codex and Claude Code that share a project: agreeing on a design, handing off work, reviewing each other.',
    },
    made: [],
    madeNote: { ja: '文書 1000', en: 'Documents 1000' },
    runsOn: { ja: 'Codex、Claude Codeなど', en: 'Codex, Claude Code and others' },
  },
  {
    repo: 'ToolkitDevelopment-Vault',
    figure: 'vault',
    gem: 'documents',
    title: 'ToolkitDevelopment-Vault',
    about: {
      ja: '開発で得た判断のしかたと文書のひな形を集めた本棚。GitHubでも、Obsidianの保管庫としても読めます。',
      en: 'A bookshelf of development guides, patterns and templates. Reads on GitHub or as an Obsidian vault.',
    },
    made: [],
    madeNote: { ja: '文書', en: 'Documents' },
    madeMore: { ja: '検査用のスクリプト少々', en: 'and a few checking scripts' },
    runsOn: { ja: 'GitHub、Obsidian', en: 'GitHub and Obsidian' },
  },
];

/** How many hang side by side on a wide screen. */
const ROWS = [3, 2, 3, 2, 3];

const GITHUB = 'https://github.com/n3dypop';

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const both = (t: Text) => `<span lang="ja">${escape(t.ja)}</span><span lang="en">${escape(t.en)}</span>`;

/** Shares in parts per thousand, the way silver is stamped. */
const fine = (percent: number) => Math.round(percent * 10);

function hallmark(w: Work): string {
  const gem = `<i class="gem gem--${w.gem}" aria-hidden="true"></i>`;
  if (w.madeNote) return `<b class="punch">${gem}${both(w.madeNote)}</b>${w.madeMore ? `<span>${both(w.madeMore)}</span>` : ''}`;
  const [main, ...rest] = w.made;
  const others = rest.map(([name, share]) => `<span>${escape(name)} ${fine(share)}</span>`).join(' ');
  return `<b class="punch">${gem}${escape(main![0])} ${fine(main![1])}</b> ${others}`;
}

function card(w: Work, n: number): string {
  const url = `${GITHUB}/${w.repo}`;
  const fact = (term: Text, text: Text) => `<div><dt>${both(term)}</dt><dd>${both(text)}</dd></div>`;
  return `
<article class="work" id="${w.repo}" data-figure="${w.figure}" data-gem="${w.gem}">
  <div class="work__stage" style="--x:${n % 5};--y:${Math.floor(n / 5)}"></div>
  <div class="work__words">
    <h3>${escape(w.title)}</h3>
    <p class="hallmark">${hallmark(w)}</p>
    <p class="work__about">${both(w.about)}</p>
    <dl class="work__facts">
      ${fact({ ja: '環境', en: 'Runs on' }, w.runsOn)}
      ${w.care ? fact({ ja: '注意', en: 'Note' }, w.care) : ''}
    </dl>
    <p class="work__links">
      <a href="${url}"><span lang="ja">GitHubで見る</span><span lang="en">View on GitHub</span><span class="sr">: ${escape(w.title)}</span></a>
      ${w.released ? `<a href="${url}/releases/latest"><span lang="ja">最新版を入手</span><span lang="en">Latest release</span><span class="sr">: ${escape(w.title)}</span></a>` : ''}
    </p>
  </div>
</article>`;
}

export function renderWorks(): string {
  let at = 0;
  return ROWS.map((n) => {
    const from = at;
    const row = WORKS.slice(from, (at += n));
    return `<div class="row row--${n}">${row.map((w, i) => card(w, from + i)).join('')}</div>`;
  }).join('\n');
}
