---
name: "IntelKit Signal Desk"
description: "A crisp, editorial-technical design system for IntelKit's automated intelligence, source extraction, and opportunity discovery workspace."
tagline: "Find • Extract • Stay Informed"
brand_version: "2.0.0"
---

# IntelKit Signal Desk — Design System

## Overview

**IntelKit Signal Desk** is built for founders, product strategists, students, and ambitious builders who triage high-signal market opportunities and competitive intelligence every day. The interface balances calm editorial clarity with technical precision: generous breathing room, crisp tabular metrics, and restrained status accents so high-value signals stand out immediately without visual noise.

The brand persona is anchored by the **IntelKit Intelligence Agent**—an approachable, hyper-capable robotic mascot equipped with signal-monitoring headphones, an active intelligence brief, and an orbital intake ring continuously ingesting from channels like **Telegram**, **YouTube**, **Instagram**, and the open web.

The aesthetic is **Modern Technical Minimalism** in light mode by default, pairing deep spruce/pine primaries with vibrant emerald-mint accents for high-priority signals, and tonal surface layering instead of heavy drop shadows.

---

## Brand Identity & Mascot Guidelines

```
          [ Antenna Beacon ]
                 o
             /-------\
    [Phone] |  ^   ^  | [Phone]
            | (Visor) |
             \-------/
             /| News |\  <--- (Orbiting: Telegram, Instagram, YouTube)
            | |[Doc] | |
```

- **Logo Lockup**: Horizontal composition featuring the IntelKit Intelligence Agent on the left, followed by the bold geometric wordmark: **Intel** (`#063D2E`) + **Kit** (`#20BF7A`), accompanied by the sub-lockup tagline `Find • Extract • Stay Informed` with a dynamic mint underline swoosh.
- **Icon Mark**: The square/rounded tile featuring the mascot, visor happy expression (`^ ^`), signal headphones, intelligence brief, and orbiting source badges (`Telegram`, `Instagram`, `YouTube`).
- **Brand Colors**:
  - **Spruce Pine** (`#063D2E` / `#0A382A`): Represents deep focus, trust, data synthesis, and technical authority.
  - **Vibrant Mint / Emerald** (`#20BF7A` / `#10B981`): Represents algorithmic vitality, fresh opportunities, and live extraction.
  - **Warm Ivory / Clean Canvas** (`#FAFBF9` / `#FFFFFF`): Creates an editorial, publication-grade reading experience.

---

## Color Tokens

The palette is anchored by a deep spruce-slate primary (`#063D2E`) that conveys analytical focus, paired with a vibrant emerald-mint secondary (`#20BF7A`) for action triggers and active states, plus a warm ochre tertiary (`#B45309`) reserved for high-intent badges and priority deadlines. Neutral cool greens and grays (`#F8FAF9` through `#E2E8E4`) establish surface hierarchy cleanly.

```yaml
colors:
  success: "#15803D"
  on-success: "#FFFFFF"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  info: "#0284C7"
  channels:
    telegram: "#229ED9"
    instagram: "#E1306C"
    youtube: "#FF0000"
    web: "#10B981"
  light:
    primary: "#063D2E"
    on-primary: "#FFFFFF"
    primary-container: "#0E5842"
    on-primary-container: "#A7F3D0"
    secondary: "#20BF7A"
    on-secondary: "#042B20"
    secondary-container: "#D5F5E3"
    on-secondary-container: "#063D2E"
    tertiary: "#B45309"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#FEF3C7"
    on-tertiary-container: "#78350F"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F8FAF9"
    on-background: "#11221C"
    surface: "#F8FAF9"
    surface-dim: "#DDE4E0"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F1F5F3"
    surface-container: "#EAEFEA"
    surface-container-high: "#E4EAE6"
    surface-container-highest: "#DCE3DF"
    on-surface: "#11221C"
    surface-variant: "#DCE5E0"
    on-surface-variant: "#415049"
    outline: "#708179"
    outline-variant: "#C2CEC7"
    inverse-surface: "#1F2F29"
    inverse-on-surface: "#EDF2EE"
    inverse-primary: "#6EE7B7"
  dark:
    primary: "#6EE7B7"
    on-primary: "#022B20"
    primary-container: "#084735"
    on-primary-container: "#A7F3D0"
    secondary: "#34D399"
    on-secondary: "#02261C"
    secondary-container: "#113A2C"
    on-secondary-container: "#A7F3D0"
    tertiary: "#FBBF24"
    on-tertiary: "#451A03"
    tertiary-container: "#78350F"
    on-tertiary-container: "#FDE68A"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#0C1814"
    on-background: "#E2EAE5"
    surface: "#0C1814"
    surface-dim: "#091410"
    surface-bright: "#243630"
    surface-container-lowest: "#060E0C"
    surface-container-low: "#11201B"
    surface-container: "#152620"
    surface-container-high: "#1C312A"
    surface-container-highest: "#233A32"
    on-surface: "#E2EAE5"
    surface-variant: "#32463F"
    on-surface-variant: "#BAC8C1"
    outline: "#85978F"
    outline-variant: "#364B43"
    inverse-surface: "#E2EAE5"
    inverse-on-surface: "#1F2F29"
    inverse-primary: "#064E3B"
```

---

## Typography

**Manrope** / **Red Hat Display** anchors page titles, hero headers, and metric callouts with crisp geometric authority. **DM Sans** / **Radio Canada Big** handles all body copy, opportunity summaries, and UI controls for effortless scanning. **Source Code Pro** / **JetBrains Mono** formats match scores, timestamps, source URLs, and crawl identifiers with `tabular-nums` alignment.

```yaml
typography:
  display-lg:
    fontFamily: "Manrope, Red Hat Display, sans-serif"
    fontSize: 40px
    fontWeight: 800
    lineHeight: 46px
    letterSpacing: -1.2px
  display-lg-mobile:
    fontFamily: "Manrope, Red Hat Display, sans-serif"
    fontSize: 30px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: -0.75px
  headline-lg:
    fontFamily: "Manrope, Red Hat Display, sans-serif"
    fontSize: 28px
    fontWeight: 800
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Manrope, Red Hat Display, sans-serif"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.25px
  title-lg:
    fontFamily: "Manrope, sans-serif"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 23px
    letterSpacing: 0px
  body-md:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  label-lg:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Source Code Pro, JetBrains Mono, monospace"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Source Code Pro, JetBrains Mono, monospace"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

---

## Layout & Spacing

Desktop layouts use a persistent 252px left navigation rail paired with a fluid main workspace (capped at 1450px max content width) on a 12-column CSS Grid with 16px gutters and 24px/37px page margins. On smaller viewports, multi-column grids collapse gracefully and the sidebar tucks behind a mobile menu trigger with scrim. Spacing follows an 8pt base structural rhythm.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 37px
```

---

## Elevation & Depth

Hierarchy is communicated through **tonal surface layering** and **crisp low-contrast ghost borders** (`outline-variant` at subtle opacity) rather than heavy drop shadows:
- **App Canvas**: Sits on `surface` (`#F8FAF9`).
- **Primary Cards & Panels**: Sit on `surface-container-lowest` (`#FFFFFF`) with 1px border `#E1E8E4`.
- **Secondary Toolbars & Input Wraps**: Sit on `surface-container-low` (`#F1F5F3`).
- **Hero & Feature Banners**: Anchored with rich deep spruce gradients (`#063D2E` to `#0B4E3C` to `#13634E`) with subtle 35% mint orbit glows.

---

## Shapes

- **Inputs, Buttons, and Chips**: Structured with `8px`–`10px` rounded corners.
- **Cards, Panels, and Banners**: `12px`–`18px` corners.
- **Pills, Status Dots, and Avatars**: Fully circular (`9999px`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 18px
  full: 9999px
```

---

## Voice & Content Strategy

Copy is direct, analytical, and concise—written like a sharp research analyst briefing a founder or ambitious builder.

- **App Name**: Always **IntelKit** (camel-case capital "I" and capital "K").
- **Tagline**: **Find • Extract • Stay Informed**
- **Terminology**: Use **Opportunity** / **Signal**, **Source** (Telegram, YouTube, Instagram, Web), **Match Score** (AI relevance), and **Pipeline / Tracker** for application stages.
- **Action Labels**: Outcome-driven verbs (`Extract Signal`, `Save to Pipeline`, `Connect Telegram Bot`, `Browse Opportunities`).
- **Numbers & Time**: Tabular numerals for all scores, counts, and timestamps (`96% match`, `12m ago`, `1,420 signals extracted`).
