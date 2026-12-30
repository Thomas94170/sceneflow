export interface AvatarBgPresetCategory {
  id: "office" | "space" | "nature" | "factory" | "studio";
  label: string;
  query: string;
  fallbackImages: readonly { id: string; title: string; url: string }[];
}

export const AVATAR_BG_PRESETS: readonly AvatarBgPresetCategory[] = [
  {
    id: "office",
    label: "Bureau moderne",
    query: "modern office interior",
    fallbackImages: [
      { id: "off-1", title: "Minimalist Office", url: "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1080&q=80" },
      { id: "off-2", title: "Creative Workspace", url: "https://images.unsplash.com/photo-1497215728101-856f4ea42174?auto=format&fit=crop&w=1080&q=80" },
      { id: "off-3", title: "Glass Meeting Room", url: "https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=1080&q=80" },
      { id: "off-4", title: "Warm Desk Setup", url: "https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=1080&q=80" },
      { id: "off-5", title: "Executive Lounge", url: "https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=1080&q=80" },
    ],
  },
  {
    id: "space",
    label: "Espace / Sci-Fi",
    query: "deep space nebula stars",
    fallbackImages: [
      { id: "spc-1", title: "Deep Nebula", url: "https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=1080&q=80" },
      { id: "spc-2", title: "Milky Way Core", url: "https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?auto=format&fit=crop&w=1080&q=80" },
      { id: "spc-3", title: "Earth Orbit", url: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1080&q=80" },
      { id: "spc-4", title: "Cosmic Dust", url: "https://images.unsplash.com/photo-1444703686981-a3abbc4d4fe3?auto=format&fit=crop&w=1080&q=80" },
      { id: "spc-5", title: "Starfield Horizon", url: "https://images.unsplash.com/photo-1506318137071-a8e063b4bec0?auto=format&fit=crop&w=1080&q=80" },
    ],
  },
  {
    id: "nature",
    label: "Nature",
    query: "forest sunlight nature",
    fallbackImages: [
      { id: "nat-1", title: "Sunlit Forest", url: "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1080&q=80" },
      { id: "nat-2", title: "Misty Mountains", url: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1080&q=80" },
      { id: "nat-3", title: "Alpine Lake", url: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1080&q=80" },
      { id: "nat-4", title: "Green Canopy", url: "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=1080&q=80" },
      { id: "nat-5", title: "Coastal Cliff", url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1080&q=80" },
    ],
  },
  {
    id: "factory",
    label: "Factory / Industrie",
    query: "modern factory industrial",
    fallbackImages: [
      { id: "fac-1", title: "Robotic Line", url: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=1080&q=80" },
      { id: "fac-2", title: "Industrial Hall", url: "https://images.unsplash.com/photo-1565043666747-69f6646db940?auto=format&fit=crop&w=1080&q=80" },
      { id: "fac-3", title: "Precision Lab", url: "https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1080&q=80" },
      { id: "fac-4", title: "Logistics Hub", url: "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1080&q=80" },
      { id: "fac-5", title: "Cleanroom Tech", url: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1080&q=80" },
    ],
  },
  {
    id: "studio",
    label: "Studio minimal",
    query: "minimalist studio backdrop",
    fallbackImages: [
      { id: "stu-1", title: "Podcast Mic Studio", url: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?auto=format&fit=crop&w=1080&q=80" },
      { id: "stu-2", title: "Warm Key Light", url: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=1080&q=80" },
      { id: "stu-3", title: "Neon Accent Studio", url: "https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=1080&q=80" },
      { id: "stu-4", title: "Architectural Wall", url: "https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1080&q=80" },
      { id: "stu-5", title: "Soft Daylight Loft", url: "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1080&q=80" },
    ],
  },
] as const;

export function resolveBackgroundPayload(input: {
  bgColor?: string;
  bgImageUrl?: string;
}): { bgColor?: string; bgImageUrl?: string } {
  const cleanImage = input.bgImageUrl?.trim();
  if (cleanImage && /^https?:\/\//i.test(cleanImage)) {
    return { bgImageUrl: cleanImage };
  }
  const cleanColor = input.bgColor?.trim();
  if (cleanColor && /^#[0-9a-fA-F]{3,6}$/.test(cleanColor)) {
    return { bgColor: cleanColor };
  }
  return {};
}
