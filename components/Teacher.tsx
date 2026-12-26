import { embedUrl } from "@/lib/video";
import { teacher as t } from "@/lib/teacher";
/** Photo, facts, videos and links. Parts with nothing in them are left out. */
export function Teacher({ heading: H = "h2" }: { heading?: "h1" | "h2" }) {
  const videos = t.videos.flatMap((v) => { const src = embedUrl(v.link); return src ? [{ ...v, src }] : []; });
  return <section className="teacher" id="teacher">
    <div className={t.portrait ? "bio with" : "bio"}>
      {t.portrait && <img src={t.portrait.src} alt={t.portrait.alt} width={t.portrait.width} height={t.portrait.height} />}
      <div><H>{t.name}</H><p className="role">{t.subject}, {t.level}</p><p>{t.intro}</p>
        <div className="row">{t.links.map((l) => <a key={l.href} className="btn quiet" href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>)}</div></div>
    </div>
    <dl className="facts">{t.facts.map((f) => <div className="card" key={f.label}><dt>{f.label}</dt>{f.items.map((i) => <dd key={i}>{i}</dd>)}</div>)}</dl>
    {videos.length > 0 && <><h2>Watch</h2><div className="cols">{videos.map((v) => <figure key={v.src}><iframe className={v.tall ? "video tall" : "video"} src={v.src} title={v.title} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /><figcaption>{v.title}</figcaption></figure>)}</div></>}
    {t.photos.length > 0 && <><h2>From the classes</h2><div className="photos">{t.photos.map((p) => <img key={p.src} src={p.src} alt={p.alt} width={p.width} height={p.height} loading="lazy" />)}</div></>}
  </section>;
}
