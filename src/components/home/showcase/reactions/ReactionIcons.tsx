import type { ReactNode } from "react";
import "./emojis.css";

/* ==========================================================================
   Emojis hechos con CSS (misma estructura de DOM que el pen original).
   Los colores viven en emojis.css y NO usan tokens, a propósito.
   ========================================================================== */

export type ReactionId = "like" | "love" | "wow" | "bored";

export const ICONS: Record<ReactionId, () => ReactNode> = {
  /* .emoji.emoji--like > .emoji__hand > .emoji__thumb */
  like: () => (
    <span className="emoji emoji--like" aria-hidden="true">
      <span className="emoji__hand">
        <span className="emoji__thumb" />
      </span>
    </span>
  ),

  /* .emoji.emoji--love > .emoji__heart */
  love: () => (
    <span className="emoji emoji--love" aria-hidden="true">
      <span className="emoji__heart" />
    </span>
  ),

  /* .emoji.emoji--wow > .emoji__face > (eyebrows, eyes, mouth) */
  wow: () => (
    <span className="emoji emoji--wow" aria-hidden="true">
      <span className="emoji__face">
        <span className="emoji__eyebrows" />
        <span className="emoji__eyes" />
        <span className="emoji__mouth" />
      </span>
    </span>
  ),

  /* .emoji.emoji--bored > .emoji__face > (eyes, mouth) + 3 × .emoji__z
     (nuevo, no estaba en el pen: carita dormida + Zzz) */
  bored: () => (
    <span className="emoji emoji--bored" aria-hidden="true">
      <span className="emoji__face">
        <span className="emoji__eyes" />
        <span className="emoji__mouth" />
      </span>
      <span className="emoji__z emoji__z--1">Z</span>
      <span className="emoji__z emoji__z--2">Z</span>
      <span className="emoji__z emoji__z--3">Z</span>
    </span>
  ),
};
