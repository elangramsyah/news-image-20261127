# The World in One Image — Friday 27 November 2026

Entry for the make.fun bounty [Sum up 27 November's world news in one image](https://make.fun/bounty/news-image-20261127).

![b](https://make.fun/badge/news-image-20261127.svg) ![r](https://make.fun/badge/news-image-20261127/elangramsyah/news-image-20261127/rank.svg) ![w](https://make.fun/badge/news-image-20261127/elangramsyah/news-image-20261127/reward.svg)

A program that draws a one-page newspaper poster summing up the world's news
of **Friday 27 November 2026** and writes it to `/output/entry.png`.

The front page leads with the extraordinary EU summit in Brussels, which
ended after more than twelve hours with no deal on the 2028–2034 budget or
the €45bn loan for Ukraine, the decision pushed to December. Around it: the
drone strike in Kuwait that killed two Italian Rheinmetall technicians,
Saudi strikes destroying 50 Houthi targets after the attack on the Aramco
refinery at Jazan, US trading partners rejecting the new tariffs proposed
for 14 economies, and Trump urging Putin to end the aggression while
welcoming him to the G20 in Florida. An "Also today" column adds North Korea
reportedly suspending military aid to Russia, Congo's Ebola outbreak passing
12,000 cases, New Zealand's final count leaving the coalition one seat
short, some 400 Bangladeshi garment factories shut over the minimum wage,
Pablo Hernández de Cos elected the ECB's next president, UK net migration at
its lowest since 1997, Nvidia restoring Jensen Huang as president and CEO,
and a closing strip — China probes Shanghai chief Chen Jining, Zelenskyy's
warning of a major strike on the power grid, the end of Spain's election
campaign and Paul Mackenzie's conviction over 123 more deaths — with sources
credited on the page and a footer line (Brent crude about $97.71, inflation
3.8%, Black Friday).

## How it works

`main.ts` (Node 22, standard library only, no network, no assets) contains
its own raster canvas with 2x supersampling, a hand-drawn stroke typeface
defined as tiny path programs, small drawn illustrations (Brussels'
Atomium ringed by the EU's twelve stars, a drone, a starburst, a tariff
tag, speech bubbles) and a PNG encoder — so every run writes exactly the
same bytes.

Run it locally:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
