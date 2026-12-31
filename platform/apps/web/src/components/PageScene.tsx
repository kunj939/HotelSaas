import Image from 'next/image';
import type { ReactNode } from 'react';

/**
 * The dark opening of every page but the home page: a full-width photo that the camera moves into on scroll.
 * `tall` fills the screen, and the title stands in the photo with the foreground in front of its feet.
 * Styles are in globals.css (.shot). Movement needs scroll-driven animations; other browsers show a still picture.
 */
export function PageScene({ photo, focus = '50% 50%', title, text, actions, tall, children }: { photo: string; focus?: string; title: string; text?: ReactNode; actions?: ReactNode; tall?: boolean; children?: ReactNode }) {
  const at = { objectPosition: focus };
  const words = <>{text && <div className="lead shot-lead">{text}</div>}{actions && <div className="mt-7 flex flex-wrap gap-3">{actions}</div>}</>;
  return (
    <section className={`shot ${tall ? 'shot-tall' : ''}`}>
      <div aria-hidden="true" className="shot-photo"><Image src={photo} alt="" fill priority sizes="100vw" style={at} /><Image src={photo} alt="" fill sizes="96px" style={at} className="shot-soft" /></div>
      <div aria-hidden="true" className="shot-shade" />
      {tall ? <>
        <div className="shot-title"><h1 className="wrap">{title}</h1></div>
        <div aria-hidden="true" className="shot-photo shot-front"><Image src={photo} alt="" fill priority sizes="100vw" style={at} /></div>
        <div className="shot-copy"><div className="wrap">{words}</div></div>
      </> : <div className="wrap shot-flow">{children ? <div className="shot-split"><div><h1 className="h1">{title}</h1>{words}</div>{children}</div> : <><h1 className="h1">{title}</h1>{words}</>}</div>}
    </section>
  );
}

/** A product screen as an exploded drawing: scrolling turns it and pulls its layers apart. */
export const Layers = ({ children }: { children: ReactNode }) => (
  <div className="layers"><div className="layers-in"><i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" /><div className="layers-top">{children}</div></div></div>
);
