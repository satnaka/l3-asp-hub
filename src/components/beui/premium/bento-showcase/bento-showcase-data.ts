import {
  Bell,
  ClipboardList,
  CreditCard,
  Database,
  FileBarChart,
  type LucideIcon,
  MessagesSquare,
} from "lucide-react";

export type BentoHeaderCopy = {
  eyebrow?: string;
  title: string;
  description?: string;
};

export type BentoTileCopy = {
  title: string;
  description: string;
};

export type BentoPerson = {
  name: string;
  avatar: string;
  /** Cursor and name-tag color class, such as `bg-blue-500`. */
  colorClassName: string;
};

/* ------------------------------------------------------------------ */
/* Live tiles                                                          */
/* ------------------------------------------------------------------ */

export type LiveSearchResult = {
  id: string;
  label: string;
  meta: string;
};

export type LivePermission = {
  id: string;
  label: string;
  description: string;
  enabled: boolean;
};

export type LiveFlowNode = {
  id: string;
  label: string;
  icon: LucideIcon;
};

export type LiveTilesData = {
  header: BentoHeaderCopy;
  collaboration: BentoTileCopy & {
    docTitle: string;
    lines: string[];
    people: BentoPerson[];
  };
  insights: BentoTileCopy & {
    metricLabel: string;
    /** Values the headline metric rolls through while visible. */
    values: number[];
    /** Twelve bar heights per step, 0 to 1. */
    bars: number[][];
    rows: { label: string; delta: string; positive: boolean }[];
  };
  search: BentoTileCopy & {
    placeholder: string;
    query: string;
    results: LiveSearchResult[];
  };
  permissions: BentoTileCopy & {
    items: LivePermission[];
  };
  flow: BentoTileCopy & {
    sources: LiveFlowNode[];
    destinations: LiveFlowNode[];
    hubLabel: string;
  };
};

const portrait = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=96&h=96&q=80`;

export const DEFAULT_LIVE_TILES: LiveTilesData = {
  header: {
    eyebrow: "Product",
    title: "One workspace that keeps up with your team",
    description:
      "Write together, find anything, see what changed, and connect the tools you already use.",
  },
  collaboration: {
    title: "Edit together in real time",
    description: "See who is in the doc and what they are working on.",
    docTitle: "Q3 launch plan",
    lines: [
      "Ship onboarding to 10%",
      "Pricing review on Thursday",
      "Draft release notes",
    ],
    people: [
      {
        name: "Maya",
        avatar: portrait("photo-1494790108377-be9c29b29330"),
        colorClassName: "bg-blue-500",
      },
      {
        name: "Theo",
        avatar: portrait("photo-1500648767791-00dcc994a43e"),
        colorClassName: "bg-orange-500",
      },
      {
        name: "Ines",
        avatar: portrait("photo-1534528741775-53994a69daeb"),
        colorClassName: "bg-teal-500",
      },
    ],
  },
  insights: {
    title: "Numbers that update themselves",
    description: "Live metrics with the trend right beside them.",
    metricLabel: "Weekly active",
    values: [18240, 18915, 19480, 20132],
    bars: [
      [0.32, 0.4, 0.36, 0.48, 0.44, 0.52, 0.5, 0.58, 0.55, 0.62, 0.6, 0.66],
      [0.36, 0.42, 0.4, 0.5, 0.48, 0.56, 0.54, 0.6, 0.62, 0.66, 0.64, 0.72],
      [0.38, 0.46, 0.44, 0.54, 0.5, 0.6, 0.58, 0.66, 0.64, 0.7, 0.72, 0.8],
      [0.4, 0.48, 0.46, 0.56, 0.54, 0.64, 0.62, 0.7, 0.7, 0.76, 0.78, 0.88],
    ],
    rows: [
      { label: "Signups", delta: "+12.4%", positive: true },
      { label: "Retention", delta: "+3.1%", positive: true },
      { label: "Churn", delta: "-0.8%", positive: false },
    ],
  },
  search: {
    title: "Find it as you type",
    description: "Docs, tasks, and people in one search.",
    placeholder: "Search everything",
    query: "launch",
    results: [
      { id: "plan", label: "Q3 launch plan", meta: "Doc" },
      { id: "budget", label: "Marketing budget", meta: "Sheet" },
      { id: "notes", label: "Launch notes draft", meta: "Doc" },
      { id: "sync", label: "Weekly design sync", meta: "Meeting" },
    ],
  },
  permissions: {
    title: "Access you can read at a glance",
    description: "Turn on what each role needs, nothing more.",
    items: [
      {
        id: "edit",
        label: "Edit docs",
        description: "Members",
        enabled: true,
      },
      {
        id: "invite",
        label: "Invite guests",
        description: "Admins",
        enabled: false,
      },
      {
        id: "export",
        label: "Export data",
        description: "Owners",
        enabled: true,
      },
    ],
  },
  flow: {
    title: "Connect the tools you already use",
    description:
      "Events flow in from your stack, get cleaned up once, and land wherever your team needs them.",
    sources: [
      { id: "forms", label: "Forms", icon: ClipboardList },
      { id: "billing", label: "Billing", icon: CreditCard },
      { id: "support", label: "Support", icon: MessagesSquare },
    ],
    destinations: [
      { id: "warehouse", label: "Warehouse", icon: Database },
      { id: "alerts", label: "Alerts", icon: Bell },
      { id: "reports", label: "Reports", icon: FileBarChart },
    ],
    hubLabel: "Workspace",
  },
};

/* ------------------------------------------------------------------ */
/* Photo mosaic                                                        */
/* ------------------------------------------------------------------ */

export type PhotoMosaicPhoto = {
  src: string;
  alt: string;
};

export type PhotoMosaicSwatch = {
  name: string;
  hex: string;
};

export type PhotoMosaicData = {
  header: BentoHeaderCopy;
  lead: BentoTileCopy & {
    cta: string;
    ctaHref: string;
    /** Mesh-gradient colors for the shader stage. */
    colors: string[];
    /** Six photos for the library panel on the stage. */
    photos: PhotoMosaicPhoto[];
  };
  compare: BentoTileCopy & {
    photo: PhotoMosaicPhoto;
    beforeLabel: string;
    afterLabel: string;
    sliderLabel: string;
  };
  albums: BentoTileCopy & {
    albumName: string;
    count: number;
    photos: PhotoMosaicPhoto[];
  };
  palette: BentoTileCopy & {
    photo: PhotoMosaicPhoto;
    swatches: PhotoMosaicSwatch[];
    copiedLabel: string;
  };
  sharing: BentoTileCopy & {
    people: BentoPerson[];
    statusLabel: string;
  };
};

const landscape = (id: string, w = 900) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

export const DEFAULT_PHOTO_MOSAIC: PhotoMosaicData = {
  header: {
    eyebrow: "Photo library",
    title: "Every shot, sorted and ready to share",
    description:
      "Edit, group, and send your photos without leaving the library.",
  },
  lead: {
    title: "Your whole library, one calm place",
    description:
      "Import from any device and pick up where you left off on the next one.",
    cta: "Start free",
    ctaHref: "#",
    colors: ["#f59e0b", "#fb923c", "#38bdf8", "#14b8a6"],
    photos: [
      {
        src: landscape("photo-1501785888041-af3ef285b470", 320),
        alt: "Lake between mountains",
      },
      {
        src: landscape("photo-1469474968028-56623f02e42e", 320),
        alt: "Sunlit green valley",
      },
      {
        src: landscape("photo-1464822759023-fed622ff2c3b", 320),
        alt: "Snowy mountain peak",
      },
      {
        src: landscape("photo-1441974231531-c6227db76b6e", 320),
        alt: "Forest in morning light",
      },
      {
        src: landscape("photo-1470770841072-f978cf4d019e", 320),
        alt: "Cabin by a lake",
      },
      {
        src: landscape("photo-1472396961693-142e6e269027", 320),
        alt: "Granite peak above a meadow",
      },
    ],
  },
  compare: {
    title: "Fix the light in one pass",
    description: "Drag to compare the original with the edit.",
    photo: {
      src: landscape("photo-1501785888041-af3ef285b470", 1200),
      alt: "Lake between mountains at sunrise",
    },
    beforeLabel: "Original",
    afterLabel: "Edited",
    sliderLabel: "Compare original and edited photo",
  },
  albums: {
    title: "Albums that build themselves",
    description: "Trips and people are grouped as you shoot.",
    albumName: "Weekend in the hills",
    count: 128,
    photos: [
      {
        src: landscape("photo-1469474968028-56623f02e42e", 480),
        alt: "Sunlight over a green valley",
      },
      {
        src: landscape("photo-1464822759023-fed622ff2c3b", 480),
        alt: "Snowy mountain peak",
      },
      {
        src: landscape("photo-1441974231531-c6227db76b6e", 480),
        alt: "Sun through a forest",
      },
    ],
  },
  palette: {
    title: "Pull a palette from any photo",
    description: "Tap a swatch to copy its hex.",
    photo: {
      src: landscape("photo-1470770841072-f978cf4d019e", 600),
      alt: "Cabin by a lake under a pale sky",
    },
    swatches: [
      { name: "Lake", hex: "#3E6F7A" },
      { name: "Pine", hex: "#2F4A3A" },
      { name: "Sky", hex: "#BFD3DA" },
      { name: "Dock", hex: "#8A6A4F" },
    ],
    copiedLabel: "Copied",
  },
  sharing: {
    title: "Share without the back and forth",
    description: "One link, and everyone sees new photos as you add them.",
    statusLabel: "viewing now",
    people: [
      {
        name: "Maya",
        avatar: portrait("photo-1494790108377-be9c29b29330"),
        colorClassName: "bg-blue-500",
      },
      {
        name: "Theo",
        avatar: portrait("photo-1500648767791-00dcc994a43e"),
        colorClassName: "bg-orange-500",
      },
      {
        name: "Ines",
        avatar: portrait("photo-1534528741775-53994a69daeb"),
        colorClassName: "bg-teal-500",
      },
      {
        name: "Sam",
        avatar: portrait("photo-1507003211169-0a1dd7228f2d"),
        colorClassName: "bg-amber-500",
      },
    ],
  },
};

