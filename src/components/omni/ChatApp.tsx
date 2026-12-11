import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUp, Brain, Check, Code2, Copy, FolderKanban, GitBranch, Ghost, Globe, ImagePlus, LogOut,
  Menu, Mic, MoreHorizontal, Paperclip, Pencil, Pin, PinOff, Plus, Search, Sigma, Sparkle, Square,
  ThumbsDown, ThumbsUp, Trash2, Volume2, Wand2, X, Zap, AudioLines, ChevronDown, VolumeX, FileDown, Settings2,
} from "lucide-react";
import { signOutLocal, type LocalUser } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { OmniLogo } from "./OmniLogo";
import { Markdown } from "./Markdown";
import { greetingFor } from "@/lib/greeting";

type Mode = "instant" | "think" | "reasoning" | "build" | "web" | "generate";
type Project = { id: string; user_id: string; name: string; instructions: string; created_at: string };
type Msg = { id: string; conversation_id?: string; user_id?: string; role: "user" | "assistant"; content: string; feedback?: number | null; persisted?: boolean; created_at?: string };
type Conv = { id: string; user_id: string; title: string; pinned: boolean; updated_at: string; project_id: string | null };

const MODES: { id: Mode; label: string; desc: string; icon: typeof Zap; soon?: boolean }[] = [
  { id: "instant", label: "Instant reply", desc: "Fast, concise answers", icon: Zap },
  { id: "think", label: "Think deep", desc: "Careful, thorough thinking", icon: Brain },
  { id: "reasoning", label: "Reasoning & Math", desc: "Rigorous step-by-step", icon: Sigma },
  { id: "build", label: "Build", desc: "Create websites and apps", icon: Code2 },
  { id: "generate", label: "Generate", desc: "Create images from text", icon: ImagePlus },
  { id: "web", label: "Web search", desc: "Latest info with sources", icon: Globe },
];

const uid = () => crypto.randomUUID();

const CONVS_KEY = "omniai_local_conversations";
const MSGS_KEY = "omniai_local_messages";
const PROJECTS_KEY = "omniai_local_projects";

function readStore<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore<T>(key: string, value: T) {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(key, JSON.stringify(value));
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function generateLocalReply(prompt: string, mode: Mode, firstName: string, projectInstructions?: string): string {
  const cleanPrompt = prompt.trim();
  const modeLabel = MODES.find((m) => m.id === mode)?.label ?? mode;
  const projectNote = projectInstructions?.trim()
    ? `\n\n> Active project instructions: ${projectInstructions.trim()}`
    : "";

  if (mode === "build") {
    return `Here is a standalone starter template based on your request:\n\n\`\`\`html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>OmniAI Local Preview</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0f172a; color: #f8fafc; }
    .card { max-width: 520px; padding: 2rem; border-radius: 1rem; background: #1e293b; box-shadow: 0 20px 40px rgba(0,0,0,.35); }
    h1 { margin-top: 0; font-size: 1.5rem; }
    p { color: #cbd5e1; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Standalone Preview</h1>
    <p>Prompt: ${cleanPrompt.replace(/[<>&]/g, "")}</p>
  </div>
</body>
</html>
\`\`\`\n\n- Running in **offline standalone mode** (all external APIs removed).${projectNote}`;
  }

  return `Hi ${firstName}! OmniAI is running in **standalone offline mode** with all external APIs and cloud connections removed.\n\n- **Mode:** ${modeLabel}\n- **Your prompt:** ${cleanPrompt || "(attachment only)"}${projectNote}`;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function getRecognition(): any {
  const w = window as any;
  const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!SR) return null;
  const r = new SR();
  r.interimResults = true;
  r.continuous = false;
  r.lang = navigator.language || "en-US";
  return r;
}

function speak(text: string, onEnd?: () => void) {
  const clean = text.replace(/```[\s\S]*?```/g, " code block ").replace(/[#*_`$>|]/g, "");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = navigator.language || "en-US";
  if (onEnd) u.onend = onEnd;
  speechSynthesis.speak(u);
}

function exportPdf(title: string, html: string) {
  const w = window.open("", "_blank");
  if (!w) { toast.error("Please allow pop-ups to download the PDF."); return; }
  const esc = title.replace(/[<>&]/g, "");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
<style>body{font-family:Georgia,serif;max-width:760px;margin:40px auto;padding:0 24px;color:#111;line-height:1.6}
h1.t{font-family:system-ui,sans-serif;font-size:22px;border-bottom:2px solid #3b82f6;padding-bottom:8px}
.role{font-family:system-ui,sans-serif;font-size:12px;text-transform:uppercase;color:#3b82f6;margin-top:28px;letter-spacing:.08em}
pre{background:#f4f4f5;padding:12px;border-radius:8px;white-space:pre-wrap;font-size:12px}button{display:none}
img{max-width:100%;border-radius:12px}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:6px 10px}
@media print{a{color:#111}}</style></head><body><h1 class="t">${esc}</h1>${html}
<script>window.onload=()=>setTimeout(()=>window.print(),600)<\/script></body></html>`);
  w.document.close();
}

export function ChatApp({ user }: { user: LocalUser }) {
  const name = user.name || user.email?.split("@")[0] || "there";
  const firstName = name.split(" ")[0] ?? name;

  const [convs, setConvs] = useState<Conv[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mode, setMode] = useState<Mode>("instant");
  const [streaming, setStreaming] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const [autoCorrect, setAutoCorrect] = useState(false);
  const [search, setSearch] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceState, setVoiceState] = useState<"listening" | "thinking" | "speaking" | "idle">("idle");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<string | null>(null);
  const [projectEdit, setProjectEdit] = useState<{ id?: string; name: string; instructions: string } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const voiceOpenRef = useRef(false);
  const greeting = useMemo(() => greetingFor(new Date().getHours()), []);

  const loadConvs = useCallback(() => {
    const all = readStore<Conv[]>(CONVS_KEY, [])
      .filter((c) => c.user_id === user.id)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    setConvs(all);
  }, [user.id]);

  const loadProjects = useCallback(() => {
    const all = readStore<Project[]>(PROJECTS_KEY, [])
      .filter((p) => p.user_id === user.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    setProjects(all);
  }, [user.id]);

  useEffect(() => {
    loadConvs();
    loadProjects();
    if (typeof window !== "undefined" && window.innerWidth < 768) setSidebarOpen(false);
  }, [loadConvs, loadProjects]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  function openConv(id: string) {
    abortRef.current?.abort();
    setTemporary(false);
    setActiveId(id);
    setActiveProject(convs.find((c) => c.id === id)?.project_id ?? activeProject);
    const allMsgs = readStore<Msg[]>(MSGS_KEY, [])
      .filter((m) => m.conversation_id === id)
      .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
    setMessages(allMsgs.map((m) => ({ ...m, persisted: true })));
    if (window.innerWidth < 768) setSidebarOpen(false);
  }

  function newChat(temp = false) {
    abortRef.current?.abort();
    setActiveId(null);
    setMessages([]);
    setTemporary(temp);
    setInput("");
  }

  function ensureConv(firstPrompt: string): string | null {
    if (temporary) return null;
    if (activeId) return activeId;
    const title = firstPrompt.replace(/\s+/g, " ").slice(0, 60) || "New chat";
    const newConv: Conv = {
      id: uid(),
      user_id: user.id,
      title,
      pinned: false,
      updated_at: new Date().toISOString(),
      project_id: activeProject,
    };
    const all = readStore<Conv[]>(CONVS_KEY, []);
    writeStore(CONVS_KEY, [newConv, ...all]);
    setActiveId(newConv.id);
    loadConvs();
    return newConv.id;
  }

  function saveMsg(convId: string | null, m: Msg) {
    if (!convId) return;
    const allMsgs = readStore<Msg[]>(MSGS_KEY, []);
    writeStore(MSGS_KEY, [
      ...allMsgs,
      { ...m, conversation_id: convId, user_id: user.id, created_at: new Date().toISOString() },
    ]);
    const allConvs = readStore<Conv[]>(CONVS_KEY, []);
    writeStore(
      CONVS_KEY,
      allConvs.map((c) => (c.id === convId ? { ...c, updated_at: new Date().toISOString() } : c)),
    );
    loadConvs();
  }

  async function runAssistant(history: Msg[], convId: string | null, onDone?: (text: string) => void) {
    const aId = uid();
    setMessages([...history, { id: aId, role: "assistant", content: "" }]);
    setStreaming(true);
    const ac = new AbortController();
    abortRef.current = ac;

    const lastUser = [...history].reverse().find((m) => m.role === "user");
    const projectInstructions = projects.find((p) => p.id === activeProject)?.instructions;
    const fullReply = generateLocalReply(lastUser?.content ?? "", mode, firstName, projectInstructions);

    let text = "";
    try {
      const words = fullReply.split(/(\s+)/);
      for (const chunk of words) {
        if (ac.signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        text += chunk;
        setMessages((ms) => ms.map((m) => (m.id === aId ? { ...m, content: text } : m)));
        await new Promise((r) => setTimeout(r, 12));
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        toast.error((e as Error).message);
        if (!text) setMessages((ms) => ms.filter((m) => m.id !== aId));
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
      if (text.trim()) {
        saveMsg(convId, { id: aId, role: "assistant", content: text });
        setMessages((ms) => ms.map((m) => (m.id === aId ? { ...m, persisted: !!convId } : m)));
        onDone?.(text);
      }
    }
  }

  function correctText(t: string) {
    const trimmed = t.replace(/\s+/g, " ").trim();
    if (!trimmed) return t;
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }

  async function send(raw?: string, onDone?: (text: string) => void) {
    let text = (raw ?? input).trim();
    if ((!text && files.length === 0) || streaming) return;
    if (autoCorrect && text) text = correctText(text);
    let content = text;
    for (const f of files) {
      const isImg = f.type.startsWith("image/");
      const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      const label = f.name.replace(/[[\]]/g, "");
      if (isImg) {
        try {
          const dataUrl = await readFileAsDataUrl(f);
          content += `\n\n![${label}](${dataUrl})`;
        } catch {
          toast.error(`Couldn't read ${f.name}`);
        }
      } else if (isPdf) {
        content += `\n\n_(Attached PDF: ${label})_`;
      } else if (f.type.startsWith("text/") || /\.(md|json|csv|js|ts|tsx|py|html|css|java|c|cpp|txt|xml|yml|yaml|sql)$/i.test(f.name)) {
        const body = (await f.text()).slice(0, 60000);
        content += `\n\n**Attached file: ${f.name}**\n\`\`\`\n${body}\n\`\`\``;
      } else {
        content += `\n\n_(Attached: ${f.name} — this file type can't be read locally)_`;
      }
    }
    setInput("");
    setFiles([]);
    const userMsg: Msg = { id: uid(), role: "user", content };
    const history = [...messages, userMsg];
    setMessages(history);
    const convId = ensureConv(text || files[0]?.name || "New chat");
    saveMsg(convId, userMsg);
    await runAssistant(history, convId, onDone);
  }

  function deletePair(id: string) {
    const i = messages.findIndex((m) => m.id === id);
    const ids = [id];
    const nx = messages[i + 1]; if (nx?.role === "assistant") ids.push(nx.id);
    setMessages((ms) => ms.filter((m) => !ids.includes(m.id)));
    if (activeId) {
      const allMsgs = readStore<Msg[]>(MSGS_KEY, []);
      writeStore(MSGS_KEY, allMsgs.filter((m) => !ids.includes(m.id)));
    }
  }

  async function submitEdit() {
    if (!editing || streaming) return;
    const i = messages.findIndex((m) => m.id === editing.id);
    const removed = messages.slice(i).map((m) => m.id);
    const userMsg: Msg = { id: uid(), role: "user", content: editing.text };
    const history = [...messages.slice(0, i), userMsg];
    setEditing(null);
    if (activeId) {
      const allMsgs = readStore<Msg[]>(MSGS_KEY, []);
      writeStore(MSGS_KEY, allMsgs.filter((m) => !removed.includes(m.id)));
    }
    setMessages(history);
    saveMsg(activeId, userMsg);
    await runAssistant(history, activeId);
  }

  function feedback(id: string, val: number) {
    const m = messages.find((x) => x.id === id);
    const next = m?.feedback === val ? null : val;
    setMessages((ms) => ms.map((x) => (x.id === id ? { ...x, feedback: next } : x)));
    if (activeId) {
      const allMsgs = readStore<Msg[]>(MSGS_KEY, []);
      writeStore(MSGS_KEY, allMsgs.map((x) => (x.id === id ? { ...x, feedback: next } : x)));
    }
    if (next) toast.success("Thanks for the feedback!");
  }

  function branch(id: string) {
    const i = messages.findIndex((m) => m.id === id);
    const slice = messages.slice(0, i + 1);
    const title = "Branch · " + (convs.find((c) => c.id === activeId)?.title ?? slice[0]?.content.slice(0, 40) ?? "chat");
    const newConv: Conv = {
      id: uid(),
      user_id: user.id,
      title: title.slice(0, 70),
      pinned: false,
      updated_at: new Date().toISOString(),
      project_id: activeProject,
    };
    const allConvs = readStore<Conv[]>(CONVS_KEY, []);
    writeStore(CONVS_KEY, [newConv, ...allConvs]);

    const allMsgs = readStore<Msg[]>(MSGS_KEY, []);
    const cloned = slice.map((m, idx) => ({
      ...m,
      id: uid(),
      conversation_id: newConv.id,
      user_id: user.id,
      created_at: new Date(Date.now() + idx).toISOString(),
    }));
    writeStore(MSGS_KEY, [...allMsgs, ...cloned]);
    loadConvs();
    openConv(newConv.id);
    toast.success("Branched into a new chat");
  }

  function togglePin(c: Conv) {
    const allConvs = readStore<Conv[]>(CONVS_KEY, []);
    writeStore(CONVS_KEY, allConvs.map((x) => (x.id === c.id ? { ...x, pinned: !c.pinned } : x)));
    loadConvs();
  }

  function removeConv(id: string) {
    const allConvs = readStore<Conv[]>(CONVS_KEY, []);
    writeStore(CONVS_KEY, allConvs.filter((x) => x.id !== id));
    const allMsgs = readStore<Msg[]>(MSGS_KEY, []);
    writeStore(MSGS_KEY, allMsgs.filter((m) => m.conversation_id !== id));
    if (activeId === id) newChat();
    loadConvs();
  }

  function saveRename() {
    if (!renaming) return;
    const allConvs = readStore<Conv[]>(CONVS_KEY, []);
    writeStore(
      CONVS_KEY,
      allConvs.map((x) => (x.id === renaming.id ? { ...x, title: renaming.title.trim() || "Untitled" } : x)),
    );
    setRenaming(null);
    loadConvs();
  }

  function saveProject() {
    if (!projectEdit?.name.trim()) return;
    const row = { name: projectEdit.name.trim(), instructions: projectEdit.instructions };
    const allProjects = readStore<Project[]>(PROJECTS_KEY, []);
    if (projectEdit.id) {
      writeStore(PROJECTS_KEY, allProjects.map((p) => (p.id === projectEdit.id ? { ...p, ...row } : p)));
    } else {
      const created: Project = { id: uid(), user_id: user.id, ...row, created_at: new Date().toISOString() };
      writeStore(PROJECTS_KEY, [...allProjects, created]);
      setActiveProject(created.id);
      newChat();
    }
    setProjectEdit(null);
    loadProjects();
  }

  function deleteProject(id: string) {
    const allProjects = readStore<Project[]>(PROJECTS_KEY, []);
    writeStore(PROJECTS_KEY, allProjects.filter((p) => p.id !== id));
    const allConvs = readStore<Conv[]>(CONVS_KEY, []);
    writeStore(CONVS_KEY, allConvs.map((c) => (c.project_id === id ? { ...c, project_id: null } : c)));
    if (activeProject === id) setActiveProject(null);
    loadProjects();
    loadConvs();
  }

  function exportMsg(id: string) {
    const el = document.getElementById(`msg-${id}`);
    if (el) exportPdf("OmniAI reply", el.innerHTML);
  }

  function exportChat() {
    const html = messages.map((m) => `<div class="role">${m.role === "user" ? firstName : "OmniAI"}</div>${document.getElementById(`msg-${m.id}`)?.innerHTML ?? ""}`).join("");
    exportPdf(convs.find((c) => c.id === activeId)?.title ?? "OmniAI chat", html);
  }

  function dictate() {
    const r = getRecognition();
    if (!r) { toast.error("Voice typing isn't supported in this browser."); return; }
    const base = input;
    setListening(true);
    r.onresult = (e: any) => {
      const t = Array.from(e.results).map((x: any) => x[0].transcript).join("");
      setInput((base ? base + " " : "") + t);
    };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); toast.error("Microphone access is needed for voice typing."); };
    r.start();
  }

  /* Voice chat loop */
  function voiceListen() {
    if (!voiceOpenRef.current) return;
    const r = getRecognition();
    if (!r) { toast.error("Voice chat isn't supported in this browser."); return; }
    let final = "";
    setVoiceState("listening");
    r.onresult = (e: any) => { final = Array.from(e.results).map((x: any) => x[0].transcript).join(""); };
    r.onend = () => {
      if (!voiceOpenRef.current) return;
      if (!final.trim()) { setVoiceState("idle"); return; }
      setVoiceState("thinking");
      send(final, (reply) => {
        if (!voiceOpenRef.current) return;
        setVoiceState("speaking");
        speak(reply, () => voiceListen());
      });
    };
    r.onerror = () => setVoiceState("idle");
    r.start();
  }
  function openVoice() {
    voiceOpenRef.current = true;
    setVoiceOpen(true);
    speak(`Hi ${firstName}! What's on your mind?`, () => voiceListen());
    setVoiceState("speaking");
  }
  function closeVoice() {
    voiceOpenRef.current = false;
    setVoiceOpen(false);
    setVoiceState("idle");
    speechSynthesis.cancel();
  }

  function readAloud(m: Msg) {
    if (speakingId === m.id) { speechSynthesis.cancel(); setSpeakingId(null); return; }
    setSpeakingId(m.id);
    speak(m.content, () => setSpeakingId(null));
  }

  const filtered = convs.filter((c) => (!activeProject || c.project_id === activeProject) && c.title.toLowerCase().includes(search.toLowerCase()));
  const pinned = filtered.filter((c) => c.pinned);
  const recent = filtered.filter((c) => !c.pinned);
  const currentMode = MODES.find((m) => m.id === mode)!;
  const empty = messages.length === 0;

  const ConvRow = ({ c }: { c: Conv }) => (
    <div className={cn("group flex items-center rounded-lg pr-1 text-sm hover:bg-sidebar-accent", activeId === c.id && "bg-sidebar-accent")}>
      <button onClick={() => openConv(c.id)} className="flex-1 truncate px-3 py-2 text-left">{c.title}</button>
      <DropdownMenu>
        <DropdownMenuTrigger className="rounded-md p-1 opacity-0 hover:bg-accent group-hover:opacity-100 data-[state=open]:opacity-100" aria-label="Chat options">
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => togglePin(c)}>{c.pinned ? <PinOff /> : <Pin />}{c.pinned ? "Unpin" : "Pin"}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setRenaming({ id: c.id, title: c.title })}><Pencil />Rename</DropdownMenuItem>
          <DropdownMenuItem className="text-destructive" onClick={() => removeConv(c.id)}><Trash2 />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar */}
      <aside className={cn("fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-sidebar-border bg-sidebar transition-transform md:static", sidebarOpen ? "translate-x-0" : "-translate-x-full md:hidden")}>
        <div className="flex items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2 font-semibold tracking-tight"><OmniLogo className="size-6" /> OmniAI</div>
          <button onClick={() => setSidebarOpen(false)} className="rounded-md p-1.5 hover:bg-sidebar-accent" aria-label="Close sidebar"><X className="size-4" /></button>
        </div>
        <div className="space-y-1 px-3">
          <button onClick={() => newChat()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-sidebar-accent"><Plus className="size-4" /> New chat</button>
          <button onClick={() => newChat(true)} className={cn("flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-sidebar-accent", temporary && "bg-sidebar-accent")}><Ghost className="size-4" /> Temporary chat</button>
          <div className="flex items-center gap-2 px-3 pb-1 pt-2 text-xs text-muted-foreground"><FolderKanban className="size-3.5" /> Projects
            <button onClick={() => setProjectEdit({ name: "", instructions: "" })} className="ml-auto rounded p-0.5 hover:bg-sidebar-accent hover:text-foreground" aria-label="New project"><Plus className="size-3.5" /></button>
          </div>
          {projects.map((p) => (
            <div key={p.id} className={cn("group flex items-center rounded-lg pr-1 text-sm hover:bg-sidebar-accent", activeProject === p.id && "bg-sidebar-accent")}>
              <button onClick={() => { setActiveProject(activeProject === p.id ? null : p.id); newChat(); }} className="flex flex-1 items-center gap-2 truncate px-3 py-1.5 text-left"><span className="size-2 rounded-full bg-aurora" />{p.name}</button>
              <DropdownMenu>
                <DropdownMenuTrigger className="rounded-md p-1 opacity-0 hover:bg-accent group-hover:opacity-100" aria-label="Project options"><MoreHorizontal className="size-4" /></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setProjectEdit(p)}><Settings2 />Edit project</DropdownMenuItem>
                  <DropdownMenuItem className="text-destructive" onClick={() => deleteProject(p.id)}><Trash2 />Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
          {projects.length === 0 && <p className="px-3 text-xs text-muted-foreground">Group chats with shared instructions</p>}
          <div className="relative pt-2">
            <Search className="absolute left-3 top-1/2 mt-1 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search chats" className="h-9 rounded-lg border-transparent bg-sidebar-accent pl-9" />
          </div>
        </div>
        <div className="mt-3 flex-1 overflow-y-auto px-3 pb-3">
          {pinned.length > 0 && (<><p className="px-3 pb-1 pt-3 text-xs text-muted-foreground">Pinned</p>{pinned.map((c) => <ConvRow key={c.id} c={c} />)}</>)}
          <p className="px-3 pb-1 pt-3 text-xs text-muted-foreground">{activeProject ? `In ${projects.find((p) => p.id === activeProject)?.name ?? "project"}` : "Recent"}</p>
          {recent.map((c) => <ConvRow key={c.id} c={c} />)}
          {recent.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">{search ? "No matches" : "No chats yet"}</p>}
        </div>
        <div className="flex items-center gap-3 border-t border-sidebar-border px-4 py-3">
          <div className="flex size-8 items-center justify-center rounded-full bg-aurora text-sm font-semibold text-primary-foreground">{firstName[0]?.toUpperCase()}</div>
          <div className="min-w-0 flex-1"><p className="truncate text-sm">{name}</p><p className="truncate text-xs text-muted-foreground">{user.email}</p></div>
          <button onClick={signOutLocal} className="rounded-md p-1.5 hover:bg-sidebar-accent" aria-label="Sign out"><LogOut className="size-4" /></button>
        </div>
      </aside>

      {/* Main */}
      <main className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 px-4 py-3">
          {!sidebarOpen && <button onClick={() => setSidebarOpen(true)} className="rounded-md p-1.5 hover:bg-accent" aria-label="Open sidebar"><Menu className="size-5" /></button>}
          <span className="text-sm font-medium">OmniAI</span>
          {temporary && <span className="flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs text-muted-foreground"><Ghost className="size-3" /> Temporary — not saved</span>}
          <div className="ml-auto flex items-center gap-2">
            {!empty && <button onClick={exportChat} className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm hover:bg-accent"><FileDown className="size-4" /> PDF</button>}
            <button onClick={openVoice} className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm hover:bg-accent"><AudioLines className="size-4" /> Voice</button>
          </div>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          {empty ? (
            <div className="relative flex h-full flex-col items-center justify-center px-4 pb-40">
              <div className="pointer-events-none absolute top-1/4 h-72 w-[600px] max-w-full rounded-full bg-aurora opacity-10 blur-[100px]" />
              <h1 className="relative text-center text-3xl font-medium tracking-tight md:text-4xl">
                <span className="text-aurora">{greeting}, {firstName}</span> 😊
              </h1>
              <p className="relative mt-3 text-lg text-muted-foreground">What's going on?</p>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-8 px-4 pb-48 pt-4">
              {messages.map((m, idx) => m.role === "user" ? (
                <div key={m.id} className="group flex flex-col items-end">
                  {editing?.id === m.id ? (
                    <div className="w-full max-w-[85%] rounded-2xl bg-bubble p-3">
                      <Textarea value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} className="min-h-20 border-0 bg-transparent focus-visible:ring-0" autoFocus />
                      <div className="mt-2 flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                        <Button size="sm" onClick={submitEdit}>Send</Button>
                      </div>
                    </div>
                  ) : (
                    <div id={`msg-${m.id}`} className="max-w-[85%] rounded-3xl bg-bubble px-5 py-3 text-bubble-foreground [&_img]:max-h-64 [&_img]:rounded-xl"><Markdown text={m.content} /></div>
                  )}
                  {editing?.id !== m.id && (
                    <div className="mt-1 flex gap-0.5 opacity-0 transition group-hover:opacity-100">
                      <IconBtn label="Copy prompt" onClick={() => { navigator.clipboard.writeText(m.content); toast.success("Copied"); }}><Copy /></IconBtn>
                      <IconBtn label="Edit prompt" onClick={() => setEditing({ id: m.id, text: m.content })}><Pencil /></IconBtn>
                      <IconBtn label="Delete prompt and reply" onClick={() => deletePair(m.id)}><Trash2 /></IconBtn>
                    </div>
                  )}
                </div>
              ) : (
                <div key={m.id} className="group flex gap-4">
                  <OmniLogo className={cn("mt-0.5 size-7 shrink-0", streaming && idx === messages.length - 1 && "animate-orb")} />
                  <div className="min-w-0 flex-1">
                    {m.content ? <div id={`msg-${m.id}`} className="[&_img]:rounded-2xl"><Markdown text={m.content} onPreview={setPreview} /></div> : <ThinkingDots mode={mode} />}
                    {m.content && !(streaming && idx === messages.length - 1) && (
                      <div className="mt-2 flex gap-0.5">
                        <IconBtn label="Copy reply" onClick={() => { navigator.clipboard.writeText(m.content); toast.success("Copied"); }}><Copy /></IconBtn>
                        <IconBtn label="Read aloud" onClick={() => readAloud(m)}>{speakingId === m.id ? <VolumeX /> : <Volume2 />}</IconBtn>
                        <IconBtn label="Good reply" active={m.feedback === 1} onClick={() => feedback(m.id, 1)}><ThumbsUp /></IconBtn>
                        <IconBtn label="Bad reply" active={m.feedback === -1} onClick={() => feedback(m.id, -1)}><ThumbsDown /></IconBtn>
                        <IconBtn label="Download as PDF" onClick={() => exportMsg(m.id)}><FileDown /></IconBtn>
                        {!temporary && <IconBtn label="Branch to new chat" onClick={() => branch(m.id)}><GitBranch /></IconBtn>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-background via-background to-transparent px-4 pb-4 pt-10">
          <div className="pointer-events-auto mx-auto max-w-3xl">
            <div className="glow-ring rounded-3xl bg-card p-2">
              {files.length > 0 && (
                <div className="flex flex-wrap gap-2 px-2 pt-1">
                  {files.map((f, i) => (
                    <span key={i} className="flex items-center gap-1.5 rounded-lg bg-secondary px-2.5 py-1 text-xs">
                      <Paperclip className="size-3" />{f.name}
                      <button onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="Remove file"><X className="size-3" /></button>
                    </span>
                  ))}
                </div>
              )}
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder={mode === "build" ? "Describe the website or app to build…" : mode === "generate" ? "Describe the image to create…" : mode === "web" ? "Search the web for anything…" : "Ask OmniAI anything…"}
                rows={1}
                className="max-h-52 min-h-12 resize-none border-0 bg-transparent px-3 text-base shadow-none focus-visible:ring-0 dark:bg-transparent"
              />
              <div className="flex items-center gap-1 px-1">
                <input ref={fileRef} type="file" multiple accept="image/*,application/pdf,.txt,.md,.json,.csv,.js,.ts,.tsx,.py,.html,.css,.java,.c,.cpp,.xml,.yml,.yaml,.sql" hidden onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
                <IconBtn label="Attach files" big onClick={() => fileRef.current?.click()}><Paperclip /></IconBtn>
                <Popover>
                  <PopoverTrigger asChild>
                    <button className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
                      <currentMode.icon className="size-4" /> {currentMode.label} <ChevronDown className="size-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-64 rounded-2xl p-1.5">
                    {MODES.map((m) => (
                      <button key={m.id} disabled={m.soon} onClick={() => !m.soon && setMode(m.id as Mode)}
                        className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-accent disabled:opacity-50", mode === m.id && "bg-accent")}>
                        <m.icon className="size-4" />
                        <div className="flex-1"><p className="text-sm">{m.label}</p><p className="text-xs text-muted-foreground">{m.desc}</p></div>
                        {mode === m.id && <Check className="size-4" />}
                      </button>
                    ))}
                    <div className="mt-1 flex items-center gap-3 border-t px-3 pb-1 pt-2.5">
                      <Wand2 className="size-4" />
                      <div className="flex-1"><p className="text-sm">Auto-correct</p><p className="text-xs text-muted-foreground">Fix formatting before sending</p></div>
                      <Switch checked={autoCorrect} onCheckedChange={setAutoCorrect} />
                    </div>
                  </PopoverContent>
                </Popover>
                {autoCorrect && <span title="Auto-correct on"><Sparkle className="size-3.5 text-glow-2" /></span>}
                <div className="ml-auto flex items-center gap-1">
                  <IconBtn label="Voice typing" big active={listening} onClick={dictate}><Mic /></IconBtn>
                  {streaming ? (
                    <button onClick={() => abortRef.current?.abort()} aria-label="Stop" className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground"><Square className="size-3.5 fill-current" /></button>
                  ) : (
                    <button onClick={() => send()} disabled={!input.trim() && files.length === 0} aria-label="Send" className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-30"><ArrowUp className="size-4" /></button>
                  )}
                </div>
              </div>
            </div>
            <p className="mt-2 text-center text-xs text-muted-foreground">OmniAI standalone mode — all data stays in your browser.</p>
          </div>
        </div>
      </main>

      {/* Rename */}
      <Dialog open={!!renaming} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rename chat</DialogTitle></DialogHeader>
          <Input value={renaming?.title ?? ""} onChange={(e) => renaming && setRenaming({ ...renaming, title: e.target.value })} onKeyDown={(e) => e.key === "Enter" && saveRename()} autoFocus />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button><Button onClick={saveRename}>Save</Button></div>
        </DialogContent>
      </Dialog>

      {/* Project */}
      <Dialog open={!!projectEdit} onOpenChange={(o) => !o && setProjectEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{projectEdit?.id ? "Edit project" : "New project"}</DialogTitle></DialogHeader>
          <Input placeholder="Project name" value={projectEdit?.name ?? ""} onChange={(e) => projectEdit && setProjectEdit({ ...projectEdit, name: e.target.value })} autoFocus />
          <Textarea placeholder="Instructions OmniAI should follow in this project (optional)" value={projectEdit?.instructions ?? ""} onChange={(e) => projectEdit && setProjectEdit({ ...projectEdit, instructions: e.target.value })} className="min-h-28" />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setProjectEdit(null)}>Cancel</Button><Button onClick={saveProject}>Save</Button></div>
        </DialogContent>
      </Dialog>

      {/* App preview */}
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="h-[90vh] max-w-[95vw] gap-0 p-0 sm:max-w-6xl">
          <DialogHeader className="border-b px-4 py-3"><DialogTitle className="text-sm">Live preview</DialogTitle></DialogHeader>
          {preview && <iframe title="App preview" srcDoc={preview} sandbox="allow-scripts allow-forms allow-modals" className="h-full w-full rounded-b-lg bg-primary" />}
        </DialogContent>
      </Dialog>

      {/* Voice chat */}
      {voiceOpen && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background/95 backdrop-blur">
          <div className={cn("size-40 rounded-full bg-aurora blur-sm", voiceState !== "idle" && "animate-orb")} />
          <p className="mt-10 text-lg">{voiceState === "listening" ? "Listening…" : voiceState === "thinking" ? "Thinking…" : voiceState === "speaking" ? "Speaking…" : "Tap the mic to talk"}</p>
          <div className="mt-10 flex gap-4">
            <button onClick={() => { speechSynthesis.cancel(); voiceListen(); }} className="flex size-14 items-center justify-center rounded-full bg-secondary hover:bg-accent" aria-label="Talk"><Mic className="size-5" /></button>
            <button onClick={closeVoice} className="flex size-14 items-center justify-center rounded-full bg-destructive text-destructive-foreground" aria-label="End voice chat"><X className="size-5" /></button>
          </div>
        </div>
      )}
    </div>
  );
}

function IconBtn({ children, label, onClick, active, big }: { children: React.ReactNode; label: string; onClick: () => void; active?: boolean; big?: boolean }) {
  return (
    <button title={label} aria-label={label} onClick={onClick}
      className={cn("flex items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-4", big ? "size-9" : "size-8", active && "text-foreground bg-accent")}>
      {children}
    </button>
  );
}

function ThinkingDots({ mode }: { mode: Mode }) {
  return (
    <div className="flex items-center gap-2 py-1 text-sm text-muted-foreground">
      <span className="text-aurora font-medium">{mode === "instant" ? "Answering" : mode === "build" ? "Building" : mode === "generate" ? "Creating image" : mode === "web" ? "Searching the web" : "Thinking"}</span>
      <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-pulse rounded-full bg-muted-foreground" style={{ animationDelay: `${i * 150}ms` }} />)}</span>
    </div>
  );
}
