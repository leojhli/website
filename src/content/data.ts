// Any [bracketed] value is unfilled and hidden by the site. Books and music live in ./library.
// Replace values here (or swap getContent() for a CMS/API adapter later).
import { books, tracks } from "./library"

export type ContactId = "linkedin" | "github" | "resume" | "email" | "x" | "instagram"
export type Contact = {
  id: ContactId
  label: string
  href?: string
}
/** What a link shows when the pointer rests on it in Quickview. */
export type Preview =
  | { kind: "image"; src: string; caption?: string }
  | { kind: "logo"; src: string; caption?: string }
  | { kind: "video"; src: string; poster?: string; caption?: string }
  | { kind: "demo"; src: string; poster?: string; caption?: string }
  | { kind: "ascii"; src: string; caption?: string }
export type Experience = {
  id: string
  role: string
  organization: string
  /** Square logo in public/, shown beside the organization. */
  logo?: string
  /** Accent colour for this entry in Quickview. */
  accent?: string
  preview?: Preview
  url?: string
  dates: string
  /** A few words: what this is, for a reader who only skims. */
  brief: string
  /** One line for the film's Experience chapter. */
  summary: string
  /** Full résumé bullets, listed in résumé mode. */
  points: string[]
}
/** 3D landmark that stands for a project on the Projects planet. */
export type Landmark = "lighthouse" | "observatory" | "rocket" | "windmill" | "antenna"
export type Project = {
  id: string
  landmark?: Landmark
  title: string
  /** A few words under the title: what this is, for a reader who only skims. */
  brief: string
  summary: string
  technologies: string[]
  /** Full résumé bullets, listed in résumé mode. */
  points?: string[]
  /** Accent colour for this entry in Quickview. */
  accent?: string
  preview?: Preview
  image?: string
  /** A looping, silent clip shown with the project. */
  video?: string
  poster?: string
  /** "ascii" plays `video` behind a sweeping video-to-ASCII divider. */
  demo?: "ascii"
  mediaLabel?: string
  repoUrl?: string
  liveUrl?: string
  /** Hackathon or event the project was built at, shown as a small tag by the title. */
  event?: string
}
export type Book = {
  id: string
  title: string
  author: string
  status: string
  year?: number
  pages?: number
  tags?: string[]
  synopsis?: string
  note?: string
  cover?: string
  tint: number
  height: number
}
export type Track = {
  id: string
  title: string
  artist: string
  src?: string
  artwork?: string
}
/**
 * `logo`: optional official logo file (e.g. '/logos/minecraft.svg' in public/).
 * `clip`: optional short gameplay loop (e.g. '/clips/minecraft.mp4', or an imported asset URL);
 * muted, looped, and previewed on hover. `poster`: still frame shown before playback.
 */
export type Game = {
  id: string
  name: string
  url?: string
  logo?: string
  clip?: string
  poster?: string
}

const content = {
  profile: {
    displayName: "Leo Li",
    chineseName: "李嘉和",
    intro:
      "I'm a first-year computer engineering student. I research efficient attention for Transformers, keep WATcloud's GPU cluster running, and build software for UW Reality Labs.",
    headline: "Computer Engineering @ Waterloo",
    portrait: undefined as string | undefined,
    music: { action: "/music/nightfall.mp3", reading: "/music/courtyard.mp3", foley: "/music/foley.mp3" },
  },
  contacts: [
    { id: "email", label: "Email", href: "mailto:l734li@uwaterloo.ca" },
    { id: "resume", label: "Résumé", href: "/Leo_Li_Resume.pdf?v=2026-12-06" },
    { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/leojhli/" },
    { id: "github", label: "GitHub", href: "https://github.com/leojhli" },
    { id: "x", label: "X", href: "https://x.com/leojhli" },
    { id: "instagram", label: "Instagram", href: "https://www.instagram.com/leojhli/" },
  ] as Contact[],
  experience: [
    {
      id: "fma-research",
      brief: "Cutting Transformer attention from O(n²) to O(n log n)",
      role: "Undergraduate Researcher",
      organization: "University of Waterloo",
      logo: "/logos/uwaterloo.webp",
      url: "https://uwaterloo.ca/",
      accent: "#bc8c30",
      preview: { kind: "logo", src: "/logos/uwaterloo-lg.webp", caption: "University of Waterloo" },
      dates: "Nov 2026 – Present",
      summary:
        "Researching Fast Multipole Attention, which cuts attention cost from O(n²) to O(n log n), with Prof. Giang Tran.",
      points: [
        "Researching Fast Multipole Attention (FMA) with Prof. Giang Tran: full-resolution attention for nearby tokens and learned, downsampled groups for distant ones, cutting cost from O(n²) to O(n log n).",
        "Writing FlashAttention from scratch as the base for a memory-efficient FMA implementation.",
      ],
    },
    {
      id: "watcloud",
      brief: "Keeping a student-run GPU cluster's nodes from filling their disks",
      role: "Software Engineer",
      organization: "WATcloud (WATonomous)",
      logo: "/logos/watonomous.webp",
      accent: "#4e9cda",
      url: "https://cloud.watonomous.ca/",
      preview: { kind: "logo", src: "/logos/watonomous-lg.webp", caption: "cloud.watonomous.ca" },
      dates: "Nov 2026 – Present",
      summary: "Hardening a student-run GPU cluster's Slurm nodes against disk-exhaustion outages.",
      points: [
        "Hardening 7 shared Slurm compute and login nodes on a student-run GPU cluster against disk-exhaustion outages, after a login node reached 95% root-disk usage from unbounded user writes.",
        "Isolating per-job scratch space with Slurm's job_container/tmpfs plugin and closing persistent write paths (cron, systemd linger, SysV IPC) through Ansible-managed node configuration.",
        "Reproduced a quota-escape vulnerability that let jobs bypass per-job XFS project quotas by relabeling their own files, and proposed a per-user quota backstop to close it.",
      ],
    },
    {
      id: "uw-reality-labs",
      brief: "Bringing VI-SLAM head tracking to the Qualcomm RB5",
      role: "Software Engineer",
      organization: "UW Reality Labs",
      logo: "/logos/uw-reality-labs.webp",
      accent: "#9b85d7",
      url: "https://uwrealitylabs.com/",
      preview: { kind: "logo", src: "/logos/uw-reality-labs-lg.webp", caption: "uwrealitylabs.com" },
      dates: "Sep 2026 – Present",
      summary: "Porting Basalt VI-SLAM to the Qualcomm RB5 for OpenXR head tracking.",
      points: [
        "Built a Python validation tool auditing 372 gesture recordings in 22 JSON files for data-quality issues.",
        "Porting Basalt VI-SLAM to the Qualcomm RB5 via Monado for OpenXR head tracking.",
      ],
    },
  ] as Experience[],
  /** Work outside tech, kept folded away under Experience in Quickview. */
  nonTechnical: [
    {
      id: "mac-coach",
      role: "Competitive Swim Coach",
      organization: "Markham Aquatic Club",
      logo: "/logos/markham-aquatic.webp",
      accent: "#c8a23c",
      url: "https://www.gomotionapp.com/team/canmac/page/home",
      dates: "Jan 2025 – Jun 2026",
      preview: { kind: "logo", src: "/logos/markham-aquatic-lg.webp", caption: "Markham Aquatic Club" },
    },
    {
      id: "olympian-instructor",
      role: "Swim Instructor",
      organization: "Olympian School of Swimming",
      logo: "/logos/olympian-swimming.webp",
      accent: "#5b8fd6",
      url: "https://www.olympianswimming.com/",
      dates: "May 2024 – Mar 2026",
      preview: { kind: "logo", src: "/logos/olympian-swimming-lg.webp", caption: "olympianswimming.com" },
    },
  ] as Pick<Experience, "id" | "role" | "organization" | "logo" | "accent" | "url" | "preview" | "dates">[],
  education: {
    school: "University of Waterloo",
    logo: "/logos/uwaterloo.webp",
    programUrl: "https://uwaterloo.ca/future-students/programs/computer-engineering",
    programPreview: {
      kind: "image",
      src: "/previews/uw-computer-engineering.webp",
      caption: "uwaterloo.ca · Computer Engineering",
    } as Preview,
    degree: "Bachelor of Applied Science in Computer Engineering",
    dates: "Sep 2026 – Apr 2031",
    coursework: ["Fundamentals of Programming (C++)", "Linear Algebra", "Calculus I"],
  },
  skills: [
    { label: "Languages", items: ["C++", "Python", "TypeScript"] },
    { label: "Frameworks", items: ["React", "Node.js", "PyTorch", "Jupyter"] },
    { label: "Platforms", items: ["Git", "Unity"] },
  ],
  projects: [
    {
      id: "betago",
      brief: "Go engine with its neural net written from scratch",
      landmark: "lighthouse",
      title: "BetaGo",
      accent: "#45ac7b",
      preview: { kind: "video", src: "/projects/betago.mp4", poster: "/projects/betago.jpg", caption: "BetaGo playing itself" },
      summary:
        "A 9×9 Go engine with capture, suicide, ko, and area scoring rules, an interactive board, and seeded Monte Carlo tree search. A CPU policy/value network guides the neural search and trains through a resumable self-play pipeline. Optimizing liberty checks and board copying made search 2.7× faster (312 ms to 115 ms).",
      technologies: ["C++20", "MCTS", "CNN", "KataGo", "Tk"],
      points: [
        "Built a 9×9 Go engine with UCT and AlphaZero-style PUCT search guided by a policy/value CNN, with forward pass, backprop and SGD written from scratch in C++ (no ML libraries).",
        "Built a resumable self-play loop training on MCTS visit counts from a 100-game replay buffer, promoting candidates that score 55%+ vs. the current best; bootstrapped from KataGo games over GTP.",
        "Profiled search with a custom profiler and rewrote liberty checks and board copying, cutting five 64-simulation searches from 312 ms to 115 ms (2.70×) and self-play by 1.94×, with identical moves verified by 151 tests.",
      ],
      repoUrl: "https://github.com/leojhli/BetaGo",
      video: "/projects/betago.mp4",
      poster: "/projects/betago.jpg",
      mediaLabel:
        "Timelapse of the BetaGo board window: Monte Carlo tree search as Black plays a full 9×9 game against a random player.",
    },
    {
      id: "video-to-ascii",
      brief: "React component that renders video as text, live",
      landmark: "observatory",
      title: "Video to ASCII",
      accent: "#00aab8",
      preview: { kind: "ascii", src: "/projects/cloister-clip.mp4", caption: "Live: video → ASCII" },
      summary:
        "A reusable React component that renders video as ASCII in real time. A two-pass WebGL2 pipeline matches glyphs by six regions and draws grids up to 500 columns wide at 30 FPS. It exports video in the browser at up to 1920 px, and 40 unit tests cover playback and export.",
      technologies: ["TypeScript", "React", "WebGL2", "GLSL"],
      points: [
        "Built a reusable React component that renders video as ASCII in two WebGL2 passes: a per-cell shader matches a 6-region luminance descriptor against up to 128 glyphs, then a display pass draws them from an atlas.",
        "Capped rendering at 30 FPS for grids up to 500 columns, reusing texture storage with sub-image uploads, caching uniform locations, and pausing GPU work in hidden tabs and offscreen views.",
        "Added in-browser MediaRecorder export up to 1920 px; validated with 40 Vitest unit tests and a Playwright test that checks glyph coverage and color on a recorded test video.",
      ],
      repoUrl: "https://github.com/leojhli/VideoToAscii",
      video: "/projects/cloister-clip.mp4",
      demo: "ascii",
    },
    {
      id: "did-you-even-listen",
      brief: "Obsidian plugin that finds gaps in your notes",
      preview: { kind: "demo", src: "/projects/product/did-you-even-listen.mp4", poster: "/projects/product/did-you-even-listen.webp", caption: "Did You Even Listen in Obsidian" },
      video: "/projects/product/did-you-even-listen.mp4",
      poster: "/projects/product/did-you-even-listen.webp",
      mediaLabel: "Did You Even Listen running in Obsidian.",
      landmark: "rocket",
      title: "Did You Even Listen",
      event: "EurekaHacks",
      accent: "#ce7499",
      summary:
        "An Obsidian plugin that records a lecture, transcribes it live with Groq Whisper, and compares your notes against AI-generated ones. It points out what is missing, incorrect, vague, or wordy through Socratic questions and quizzes, without handing over the answers.",
      technologies: ["TypeScript", "Obsidian API", "Groq", "esbuild"],
      points: [
        "Built an Obsidian plugin that records lectures, compares student notes with AI-generated notes, and provides targeted Socratic feedback to improve learning.",
        "Implemented real-time lecture transcription using Groq Whisper and AI-powered note analysis, metacognition assessment, and quiz generation using Llama 3.3.",
        "Designed structured JSON prompts and feedback workflows that identify missing, incorrect, vague, and verbose notes without directly revealing answers.",
      ],
      repoUrl: "https://github.com/Estarguan/DidYouEvenListen",
    },
    {
      id: "scriba",
      brief: "Learn a language from any YouTube video",
      preview: { kind: "demo", src: "/projects/scriba-demo-loop.mp4", poster: "/projects/scriba-demo-loop.webp", caption: "Scriba demo" },
      video: "/projects/scriba-demo-loop.mp4",
      poster: "/projects/scriba-demo-loop.webp",
      mediaLabel: "The Scriba demo video.",
      landmark: "windmill",
      title: "Scriba",
      event: "YC Hackathon",
      accent: "#d07e4e",
      summary:
        "A Chrome extension and Wasp app that turn any YouTube video in the language you're learning into study material. Pause and a hand-sketched scroll slides in with a Claude translation, grammar and slang notes, an isolated dialogue clip and a voiced summary. Every paused line becomes a flashcard with shadowing practice.",
      technologies: ["TypeScript", "Chrome Extension", "Wasp", "Claude", "ElevenLabs", "three.js"],
      points: [
        "Built a Chrome extension and Wasp app (YC Hackathon) that explains any paused YouTube line: it streams Claude's structured JSON and starts TTS once the summary parses (~1.5 s vs. 4–6 s).",
        "Built an audio pipeline (yt-dlp, ffmpeg, ElevenLabs Scribe and Voice Isolator), cutting video processing from over 60 s to 14 s (4.6×) by copying the AAC track instead of re-encoding it.",
        "Developed shadowing feedback that scores pronunciation word by word and compares intonation using YIN pitch tracking and DTW-aligned pitch curves in under 250 ms per take; validated with 119 unit tests.",
      ],
      repoUrl: "https://github.com/leojhli/Scriba",
    },
    {
      id: "roboflow-frame-timing",
      brief: "Benchmark of frames lost to bursty video",
      preview: { kind: "demo", src: "/projects/product/roboflow-frame-timing.mp4", poster: "/projects/product/roboflow-frame-timing.webp", caption: "auto + WAIT on a bursty camera" },
      video: "/projects/product/roboflow-frame-timing.mp4",
      poster: "/projects/product/roboflow-frame-timing.webp",
      mediaLabel: "The benchmark comparing auto mode with WAIT buffer filling on a bursty camera.",
      landmark: "antenna",
      title: "Uneven Cameras vs. Roboflow Inference",
      accent: "#7991df",
      summary:
        "A benchmark of what Roboflow Inference's live pipeline does when a camera delivers frames in bursts, after stalls or with jitter. A fake live camera tags every frame with a pixel barcode, so 52 configurations × 300 frames show exactly which frames were inferred, dropped or delayed. It found that the 1.8 processing modes are held back by the default buffer strategy.",
      technologies: ["Python", "Roboflow Inference", "YOLOv8", "OpenCV", "Matplotlib"],
      points: [
        "Built a fake live camera that sends frames on deliberately uneven schedules (≤ 0.16 ms mean timing error) and stamps each frame's index as a 32-bit barcode that survives JPEG compression.",
        "Logged the fate of every frame across 52 pipeline configurations × 300 frames plus real YOLOv8n runs, with automatic physical sanity checks on all 56 runs.",
        "Showed that adding WAIT buffer filling raises auto mode from 29% to 79% of frames on a bursty camera, and that every_frame drops 17–70% of live frames without it; reproduced on inference 1.8.5 and 1.8.6 with a standalone script.",
      ],
      repoUrl: "https://github.com/leojhli/roboflow-frame-timing",
    },
  ] as Project[],
  beyond: {
    intro:
      "Swimming has been a big part of my life, and I've also worked as a swim coach.",
    swimming: "[Swimming story]",
    coaching: "[Coaching details]",
    funFact: "[Fun fact]",
  },
  books,
  tracks,
  games: [
    { id: "lol", name: "League of Legends" },
    { id: "valorant", name: "Valorant" },
    { id: "roblox", name: "Roblox" },
    { id: "rocket", name: "Rocket League" },
    { id: "minecraft", name: "Minecraft" },
    { id: "gd", name: "Geometry Dash" },
    { id: "clash", name: "Clash Royale" },
    { id: "brawl", name: "Brawl Stars" },
    { id: "poker", name: "Poker" },
    { id: "chess", name: "Chess" },
  ] as Game[],
}

export type Content = typeof content
export function getContent(): Content {
  return content
}
