# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Puzzle and strategy players who want short runs with a system they can learn and master. This audience is an explicit working assumption: the user asked us to choose the best fit.

## Product Purpose

Echo Grid is a harmonic-flow survival puzzle. Players move through a grid, build Flow, and survive deterministic hunters whose telegraphed moves respond to their movement habits.

## Positioning

The hunters make each run a duel with the player's own habits: their predictable, deterministic behavior can be read, learned, and challenged.

## Operating Context

Players can use the responsive web game on desktop or mobile, or the Android app bundle. A run can be started as a difficulty run, Daily challenge, or custom Lab session. Optional online features depend on a configured Supabase project.

## Capabilities and Constraints

- Supports Easy, Medium, and Hard runs, Daily challenges, and custom Lab rules.
- Hunter types adapt to movement patterns and telegraph their committed moves.
- Includes profiles, movement heatmaps, archetypes, coaching insights, deterministic replays, and shareable Ghost Brain challenges.
- Optional online rivals and leaderboards require a Supabase project.
- Preserve gameplay logic and rules; this makeover changes the interface, not the game simulation.

## Brand Commitments

Preserve the Echo Grid name and established game terminology, including Flow, Ghosts, Daily, Lab, and Ghost Brain.

## Evidence on Hand

- Product description and feature list: `README.md`.
- Existing live interface and interaction states: `src/components/EchoGrid.tsx` and related components.
- Existing icons and app marks: `public/`.
- No customer testimonials, commercial claims, or externally verified performance claims are supplied; do not invent them.

## Product Principles

- Make hunter intent readable through its existing telegraphs.
- Keep runs deterministic and replayable.
- Let players understand how their movement habits affect the challenge.
