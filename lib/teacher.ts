/** Everything the site says about the teacher. Only put confirmed facts here: students see all of it. */
export const teacher: {
  brand: string; name: string; subject: string; level: string; intro: string;
  portrait?: { src: string; alt: string; width: number; height: number };
  photos: { src: string; alt: string; width: number; height: number }[];
  videos: { title: string; link: string; shape?: "tall" | "portrait" }[];
  facts: { label: string; items: string[] }[];
  links: { label: string; href: string }[];
} = {
  brand: "SMART Political Science", // the name on his Facebook and YouTube logo
  name: "Yasiru Lakpriya",
  subject: "Political Science",
  level: "GCE Advanced Level, Arts stream",
  intro: "Yasiru Lakpriya teaches A/L Political Science in classrooms and online, for students anywhere in Sri Lanka.",
  portrait: { src: "/teacher/yasiru-lakpriya.jpg", alt: "Yasiru Lakpriya", width: 240, height: 320 }, // cut from his 2027 class poster on Facebook
  photos: [], // files go in public/teacher
  videos: [ // YouTube, Vimeo, Google Drive or public Facebook reel links; shape: tall is 9:16, portrait is 3:4, none is widescreen
    { title: "A/L Political Science with Yasiru Lakpriya", link: "https://www.facebook.com/reel/1472350791674983/", shape: "portrait" },
    { title: "තාරුණ්‍යයේ ජීවිතය හැඩගස්සන SMART Political", link: "https://www.youtube.com/shorts/TxuIRRwcg48", shape: "tall" },
  ],
  // From his public Facebook profile and posts, read on 26 December 2026
  facts: [
    { label: "Teaches at", items: ["New Sense, Moratuwa", "Vidathka, Bokundara", "Princess of Wales' College, Moratuwa"] },
    { label: "Studied", items: ["University of Sri Jayewardenepura", "Higher National Diploma in Criminology and Criminal Justice", "Diploma in Forensic Science"] },
  ],
  links: [
    { label: "Facebook", href: "https://www.facebook.com/yasiru.lakpriya/" },
    { label: "YouTube", href: "https://www.youtube.com/@SmartPoliticalScience" },
    { label: "TikTok", href: "https://www.tiktok.com/@yasirulakpriya19" },
  ],
};
