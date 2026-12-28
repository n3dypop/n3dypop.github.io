/** The works on the chain, and the HTML they are written into at build time. */

import type { Stone } from './gl/cast';

interface Text {
  ja: string;
  en: string;
}

/** What a work really puts on a screen. */
interface Screen {
  /** In src/assets/screens. */
  file: string;
  size: [width: number, height: number];
  alt: Text;
  /** Written under it. */
  note: Text;
  /** Where it can be seen, if that is public. */
  link?: string;
}

interface Work {
  /** Repository name; also the page anchor. */
  repo: string;
  /** Silver charm in public/silver. */
  figure: string;
  /** What it is set with, in a colour that is the work's own. */
  stone: Stone;
  title: string;
  /** One line, for where it hangs small. */
  short?: Text;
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
  screen?: Screen;
}

/** Works of one kind. Each kind has its own time of the day. */
interface Family {
  id: string;
  title: Text;
  /** The first one is shown large, with its screen on the wall beside it. */
  works: Work[];
}

const FAMILIES: Family[] = [
  {
    id: 'apps',
    title: { ja: '手元のアプリ', en: 'Apps at hand' },
    works: [
      {
        repo: 'pal-edit',
        figure: 'pal-edit',
        // The marks on its map.
        stone: '#50d6cc',
        title: 'Pal Edit',
        about: {
          ja: 'Palworldのセーブデータを編集し、ゲームのデータも引けるアプリ。上書きの前に、元のファイルを必ずZIPで残します。',
          en: 'Edits Palworld saves and looks up the game’s data. The original files are always zipped before anything is written over them.',
        },
        made: [['Rust', 99.9], ['PowerShell', 0.1]],
        runsOn: { ja: 'Windows 10・11', en: 'Windows 10 and 11' },
        care: { ja: '非公式。ゲームを終了してから保存', en: 'Unofficial. Quit the game before saving' },
        released: true,
        screen: {
          file: 'pal-edit',
          size: [1092, 664],
          alt: {
            ja: 'Pal Editの相性表。水、炎、氷、竜など9つの属性が、強い相手への矢印でつながっている',
            en: 'The type chart in Pal Edit: nine elements joined by arrows that point to what each is strong against',
          },
          note: { ja: '属性の相性表', en: 'The type chart' },
        },
      },
      {
        repo: 'headroom',
        figure: 'headroom',
        // The ring in its icon.
        stone: '#9aa0ff',
        title: 'Headroom',
        short: { ja: 'AIの利用枠の残りを、iPhoneのウィジェットで', en: 'What is left of your AI limits, in an iPhone widget' },
        about: {
          ja: 'Claude Code、Codex、Geminiの利用枠があとどれだけあるかを、iPhoneのウィジェットで見られます。調べるために枠を使うことはありません。',
          en: 'Shows how much of your Claude Code, Codex and Gemini limits is left, in an iPhone widget. Checking never spends the quota.',
        },
        made: [['Rust', 48.9], ['TypeScript', 27.4], ['Swift', 14.2], ['JavaScript', 9.2], ['Shell', 0.2], ['PowerShell', 0.1]],
        runsOn: { ja: 'iPhone、Windows、macOS', en: 'iPhone, Windows and macOS' },
        care: { ja: '非公式。サーバーは自分のCloudflareに置く', en: 'Unofficial. The server runs in your own Cloudflare account' },
        released: true,
        screen: {
          file: 'headroom',
          size: [1014, 910],
          alt: {
            ja: '残りがCodex 80%、Claude 65%、Gemini 72%と出た3つの輪と、Claudeの枠ごとの残りを示すカード',
            en: 'Three rings with what is left: Codex 80%, Claude 65%, Gemini 72%, and a card with each limit of Claude',
          },
          note: { ja: 'Windows版のパネル。値は見本', en: 'The panel on Windows. Sample values' },
        },
      },
      {
        repo: 'cableloom',
        figure: 'cableloom',
        // The sockets of a PC: green plays, pink records.
        stone: '#a8d93f #ff8fb8',
        title: 'Cableloom',
        short: { ja: 'Windowsの中に張る、仮想のオーディオケーブル', en: 'Virtual audio cables inside Windows' },
        about: {
          ja: 'Windowsの中に張る、仮想のオーディオケーブル。最大8本まで、それぞれが録音と再生の対になります。管理アプリはRust、ドライバーはC++です。',
          en: 'Virtual audio cables inside Windows, up to eight, each a playback and recording pair. The manager is in Rust, the driver in C++.',
        },
        made: [['C++', 60.8], ['Rust', 30.2], ['PowerShell', 6.7], ['CMake', 1.6], ['C', 0.7]],
        runsOn: { ja: 'Windows 10（2004）以降', en: 'Windows 10 version 2004 or later' },
        care: { ja: '実験中。ドライバーは未署名', en: 'An experiment. The driver is unsigned' },
      },
    ],
  },
  {
    id: 'terminal',
    title: { ja: 'ターミナルの道具', en: 'Terminal tools' },
    works: [
      {
        repo: 'CharArt.rs',
        figure: 'charart',
        // It takes on the colours of any picture.
        stone: 'opal',
        title: 'CharArt.rs',
        about: {
          ja: '画像、GIF、動画を文字の絵に変えるコマンド。ASCII、点字、半角ブロックを使い分け、色つきでも出せます。設定の自動調整つき。',
          en: 'Turns images, GIFs and videos into character art: ASCII, Braille or half blocks, plain or in color. It can tune its own settings.',
        },
        made: [['Rust', 91.7], ['Python', 8.3]],
        runsOn: { ja: 'Rust 1.89以降', en: 'Rust 1.89 or later' },
        care: { ja: '動画にはFFmpegが必要', en: 'Videos need FFmpeg' },
        screen: {
          file: 'charart',
          size: [900, 949],
          alt: {
            ja: '#や%などの文字だけで描いた三日月。リボンの輪から下がり、石がひとつついている',
            en: 'A crescent drawn only with characters such as # and %, hanging from a bow with one stone',
          },
          note: { ja: 'この鎖の先にある三日月を、文字の絵にしたもの', en: 'The crescent at the end of this chain, as characters' },
        },
      },
      {
        repo: 'Matea',
        figure: 'matea',
        // Matcha.
        stone: '#9cbf55',
        title: 'Matea',
        short: { ja: 'ターミナルのUIを作る、Rustのフレームワーク', en: 'A Rust framework for terminal interfaces' },
        about: {
          ja: 'RustでターミナルのUIを作るためのフレームワーク。名前は抹茶から。型のついた状態とメッセージ、テーマ、部品を組み合わせて画面を作ります。',
          en: 'A framework for terminal interfaces in Rust, named after matcha. Screens are put together from typed state and messages, themes and reusable parts.',
        },
        made: [['Rust', 91.1], ['Python', 8.9]],
        runsOn: { ja: 'Linux、Windows、macOS', en: 'Linux, Windows and macOS' },
        care: { ja: '実験中。crateは未公開', en: 'An experiment. No crate published yet' },
        screen: {
          file: 'matea',
          size: [1240, 590],
          alt: {
            ja: 'お茶の一覧と試飲のメモを左右に並べた、文字だけの画面。Matcha、Sencha、Hojichaと産地が並ぶ',
            en: 'A screen of text alone: a list of teas with their origins, Matcha, Sencha and Hojicha, beside tasting notes',
          },
          note: { ja: 'Mateaで組んだ見本の画面', en: 'A sample screen made with Matea' },
        },
      },
    ],
  },
  {
    id: 'pi',
    title: { ja: 'Raspberry Piの世話係', en: 'Raspberry Pi caretakers' },
    works: [
      {
        repo: 'casebmc',
        figure: 'casebmc',
        // What the LEDs of the case shine in until told otherwise.
        stone: '#0a1aff',
        title: 'casebmc',
        about: {
          ja: 'Raspberry Pi 5のケースを見守る常駐プログラム。ファン、有機ELの画面、LED、電源ボタン、UPSを受け持ちます。止まったときは、ファンが回る側に倒れます。',
          en: 'A daemon that looks after a Raspberry Pi 5 case: fans, OLED, LEDs, power button and UPS. If it stops, the case fans come on.',
        },
        made: [['Rust', 95.6], ['JavaScript', 2.1], ['Shell', 1.9], ['HTML', 0.4]],
        runsOn: { ja: 'Raspberry Pi 5（Pironman 5系）', en: 'Raspberry Pi 5 (Pironman 5 family)' },
        care: { ja: 'SunFounderとは関係のない独自の実装', en: 'Independent, not affiliated with SunFounder' },
        released: true,
        screen: {
          file: 'casebmc',
          size: [1560, 856],
          alt: {
            ja: 'CPU 37%、メモリー2.00G/8.00G、48°C、ファン3100rpm、load 0.00と、白い点で出た画面',
            en: 'White dots on black: CPU 37%, memory 2.00G/8.00G, 48°C, fan 3100rpm, load 0.00',
          },
          note: { ja: 'ケースの有機ELに出る画面。値は見本', en: 'What the OLED on the case shows. Sample values' },
        },
      },
      {
        repo: 'casebmc-server',
        figure: 'casebmc-server',
        // All well, on its dashboard.
        stone: '#74d39c',
        title: 'casebmc-server',
        short: { ja: '小さな自宅サーバーの世話を、systemdの上でまとめて', en: 'Runs a small home server through systemd' },
        about: {
          ja: '小さな自宅サーバーで動かすものを、systemdの上でまとめて世話します。調子はcasebmcの画面にも、ブラウザーのダッシュボードにも出ます。',
          en: 'Runs the stacks of a small home server through systemd. How they are doing shows on the casebmc display and on a dashboard in the browser.',
        },
        made: [['Rust', 73.2], ['JavaScript', 13.4], ['Shell', 7.4], ['HTML', 6.0]],
        runsOn: { ja: 'Debian 12以降、Raspberry Pi OS（arm64）', en: 'Debian 12 or newer, Raspberry Pi OS (arm64)' },
        released: true,
        screen: {
          file: 'casebmc-server',
          size: [1200, 1045],
          alt: {
            ja: 'dns、web、os-updateの3つがどれも動いていて、CPU 37%と48.2°Cに、1時間の線がついている画面',
            en: 'Three stacks, dns, web and os-update, all up. Below, CPU 37% and 48.2°C, each with its line for the last hour',
          },
          note: { ja: 'ブラウザーで見るダッシュボード。値は見本', en: 'The dashboard in the browser. Sample values' },
        },
      },
    ],
  },
  {
    id: 'ai',
    title: { ja: 'AIと働く仕組み', en: 'Working with AI' },
    works: [
      {
        repo: 'repo-autopilot',
        figure: 'repo-autopilot',
        // The sky an autopilot flies in.
        stone: '#5bb8ea',
        title: 'repo-autopilot',
        about: {
          ja: 'リポジトリにAIの点検係をつける、GitHub Actionsのワークフロー集。Claude CodeとOpenAIのAPIが互いの仕事を確かめ、書き込みの前には機械的な検査が必ず入ります。',
          en: 'GitHub Actions workflows that give a repository an AI review team. Claude Code and the OpenAI API check each other, with mechanical gates before every write.',
        },
        made: [['JavaScript', 99.6], ['PowerShell', 0.4]],
        runsOn: { ja: 'GitHub Actions、Node.js 22', en: 'GitHub Actions, Node.js 22' },
        screen: {
          file: 'repo-autopilot',
          size: [1440, 940],
          alt: {
            ja: 'AI Nightly Testsという題のプルリクエスト。2つのファイルで、テストが通る行の割合が0%から99.50%と99.21%に上がった表がある',
            en: 'A pull request titled AI Nightly Tests. A table shows line coverage of two files going from 0% to 99.50% and 99.21%',
          },
          note: { ja: '実際のプルリクエスト', en: 'A pull request it opened' },
          link: 'https://github.com/n3dypop/CodexPulse/pull/5',
        },
      },
      {
        repo: 'CodexPulse',
        figure: 'codexpulse',
        // A pulse.
        stone: '#e8274f',
        title: 'CodexPulse',
        short: { ja: 'Codexの使用状況をDiscordに知らせるボット', en: 'A Discord bot that watches Codex usage' },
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
        // The coating of a lens.
        stone: '#b35ae0',
        title: 'Media Studio',
        short: { ja: '手元のPCで動かす、画像などの制作環境', en: 'A local setup for making images and more' },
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
        // The accent it starts with.
        stone: '#4176e6',
        title: 'DSH Plugins',
        short: { ja: 'DeepSeek Harnessに足す4つの拡張', en: 'Four extensions for DeepSeek Harness' },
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
        // Paper.
        stone: 'pearl',
        title: 'agent-combination',
        short: { ja: 'AIどうしが同じプロジェクトで働くためのスキル', en: 'A skill for agents that share a project' },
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
        // The purple of Obsidian.
        stone: '#7c3aed',
        title: 'ToolkitDevelopment-Vault',
        short: { ja: '判断のしかたと、文書のひな形の本棚', en: 'A bookshelf of guides and templates' },
        about: {
          ja: '開発で得た判断のしかたと文書のひな形を集めた本棚。GitHubでも、Obsidianの保管庫としても読めます。',
          en: 'A bookshelf of development guides, patterns and templates. Reads on GitHub or as an Obsidian vault.',
        },
        made: [],
        madeNote: { ja: '文書', en: 'Documents' },
        madeMore: { ja: '検査用のスクリプト少々', en: 'and a few checking scripts' },
        runsOn: { ja: 'GitHub、Obsidian', en: 'GitHub and Obsidian' },
      },
    ],
  },
];

const GITHUB = 'https://github.com/n3dypop';

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const both = (t: Text) => `<span lang="ja">${escape(t.ja)}</span><span lang="en">${escape(t.en)}</span>`;

/** Room that thin letters leave to their left, in em. Large type is moved by it, to start where the words below start. */
const ROOM: Record<string, number> = { タ: 0.11, r: 0.09, A: 0.03, T: 0.04, W: 0.03, D: 0.11, H: 0.11, M: 0.11, P: 0.11, R: 0.11 };
const edge = (s: string) => ` style="--room:${ROOM[s[0]!] ?? 0.05}"`;

/** Long names may break where a word begins. */
const named = (w: Work) => escape(w.title).replace(/([a-z])([A-Z])/g, '$1<wbr>$2');

/** Shares in parts per thousand, the way silver is stamped. */
const fine = (percent: number) => Math.round(percent * 10);

/** Its stone once more, before the name. */
function gem({ stone }: Work): string {
  if (stone === 'pearl' || stone === 'opal') return `<i class="gem gem--${stone}" aria-hidden="true"></i>`;
  const [one, two] = stone.split(' ');
  return `<i class="gem" style="--stone:${two ? `linear-gradient(90deg,${one} 50%,${two} 50%)` : one}" aria-hidden="true"></i>`;
}

function hallmark(w: Work): string {
  if (w.madeNote) return `<b class="punch">${both(w.madeNote)}</b>${w.madeMore ? `<span>${both(w.madeMore)}</span>` : ''}`;
  const [main, ...rest] = w.made;
  const others = rest.map(([name, share]) => `<span>${escape(name)} ${fine(share)}</span>`).join(' ');
  return `<b class="punch">${escape(main![0])} ${fine(main![1])}</b> ${others}`;
}

/** Everything there is to say about a work. */
function story(w: Work): string {
  const url = `${GITHUB}/${w.repo}`;
  const fact = (term: Text, text: Text) => `<div><dt>${both(term)}</dt><dd>${both(text)}</dd></div>`;
  return `
    <p class="hallmark">${hallmark(w)}</p>
    <p class="work__about">${both(w.about)}</p>
    <dl class="work__facts">
      ${fact({ ja: '環境', en: 'Runs on' }, w.runsOn)}
      ${w.care ? fact({ ja: '注意', en: 'Note' }, w.care) : ''}
    </dl>
    <p class="work__links">
      <a href="${url}"><span lang="ja">GitHubで見る</span><span lang="en">View on GitHub</span><span class="sr">: ${escape(w.title)}</span></a>
      ${w.released ? `<a href="${url}/releases/latest"><span lang="ja">最新版を入手</span><span lang="en">Latest release</span><span class="sr">: ${escape(w.title)}</span></a>` : ''}
    </p>`;
}

function screen({ file, size: [w, h], alt, note, link }: Screen, button = ''): string {
  const text = link ? `<a href="${link}">${both(note)}</a>` : both(note);
  return `
  <figure class="screen" style="--w:${w};--h:${h}">
    <img src="./src/assets/screens/${file}.webp" width="${w}" height="${h}" loading="lazy" alt="${escape(alt.ja)}" data-ja="${escape(alt.ja)}" data-en="${escape(alt.en)}" />${button}
    <figcaption>${text}</figcaption>
  </figure>`;
}

const article = (w: Work, n: number, size: string, inside: string) => `
<article class="work work--${size}" id="${w.repo}" data-figure="${w.figure}" data-stone="${w.stone}">
  <div class="work__stage" style="--x:${n % 5};--y:${Math.floor(n / 5)}"></div>${inside}
</article>`;

const HOLD = `
    <button type="button" class="stamp stamp--ink work__hold" aria-pressed="false"><span lang="ja">光にかざす</span><span lang="en">Hold to the light</span><i class="lamp" aria-hidden="true"></i></button>`;

const large = (w: Work, n: number) =>
  article(w, n, 'large', `${screen(w.screen!, HOLD)}
  <div class="work__words">
    <h4><span${edge(w.title)}>${named(w)}</span></h4>${story(w)}
  </div>`);

const small = (w: Work, n: number) =>
  article(w, n, 'small', `
  <div class="work__words">
    <h4>${gem(w)}<span${edge(w.title)}>${named(w)}</span></h4>
    <p class="work__short">${both(w.short ?? w.about)}</p>
    <p class="work__take"><button type="button"><span lang="ja">手に取る</span><span lang="en">Take a look</span><span class="sr">: ${escape(w.title)}</span></button></p>
  </div>
  <div class="work__more">${w.screen ? screen(w.screen) : ''}
    <div class="work__story">${story(w)}
    </div>
  </div>`);

/** How many small ones hang side by side. */
const abreast = (n: number) => (n === 4 ? 2 : Math.min(n, 3));

export function renderWorks(): string {
  let n = 0;
  return FAMILIES.map(({ id, title, works: [first, ...rest] }) => `
<section class="family" aria-labelledby="${id}">
  <h3 id="${id}"><span lang="ja"${edge(title.ja)}>${title.ja}</span><span lang="en"${edge(title.en)}>${title.en}</span></h3>
  <div class="row row--large">${large(first!, n++)}</div>
  <div class="row row--${abreast(rest.length)}">${rest.map((w) => small(w, n++)).join('')}</div>
</section>`).join('\n');
}
