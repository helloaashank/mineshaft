# News post workflow

How to write and publish a post on `/news`. Posts are plain markdown files in `content/news/`. The build turns each file into a static page, so there is no admin panel and no database.

## 1. Pick a topic and a category

Use one of these three categories in the frontmatter:

| `category` | Page | Use it for |
| --- | --- | --- |
| `releases` | `/news/releases` | New Minecraft versions, game drops, snapshots, betas, hotfixes |
| `mojang` | `/news/mojang` | Mojang Studios announcements, events, partnerships, statements |
| `classic` | `/news/classic` | Older Minecraft versions, old worlds, and game history |

## 2. Find the primary source

Always start from an official page. Do not write a release post from a social post, a video, or another news site alone.

- Java release notes and announcements: `minecraft.net/en-us/article/...` (look for "Minecraft: Java Edition 26.4", release candidates, snapshots).
- Bedrock changelogs: `minecraft.net/en-us/article/minecraft--bedrock-edition-...-changelog` or `feedback.minecraft.net`.
- Mojang announcements: `minecraft.net/en-us/article/...` and `mojang.com`.
- Official social accounts can confirm a date, but the article or changelog must confirm the facts.

Open the page yourself. Do not trust a search snippet for numbers, dates, or feature names.

## 3. Source checklist

Check every item before you write:

- [ ] I opened the official article or changelog page, not only a search result.
- [ ] The version number is exact (for example `26.4`, `26.4.1`, `26.70`). Check each edition separately: Java and Bedrock can have different numbers.
- [ ] The publish date is on the official page, in the page header.
- [ ] Every date in the post matches the official page. If the page says "December 8", write December 8 and add the year.
- [ ] Feature names match the official wording (biome, mob, block, item, music track, setting).
- [ ] Numbers are exact: drop rates, stack sizes, damage, dates, version numbers.
- [ ] I did not add facts from memory, other sites, or leaks. If a fact is not on an official page, leave it out.
- [ ] Rumors and unconfirmed leaks are not in the post at all.
- [ ] If a newer patch changes something (a hotfix or follow-up release), the post says so and gives its date.
- [ ] The post links to the official source page(s) in a "Sources" section.
- [ ] The post states what a normal player should know, not every line of the changelog.

## 4. Release date checklist

Release posts need extra care, because dates change:

- [ ] I checked whether the version is **out now** or only **announced**. Look for "Released", "Out now", or a future date.
- [ ] If the date is in the future, write "planned for" or "set for", not "released".
- [ ] The post date in the frontmatter is the day I publish, not the day of the release. The release date goes in the body.
- [ ] If the release was delayed or moved, I checked the newest official page and updated the post.
- [ ] The post was checked again just before publishing, because a planned date can change in the last days.

## 5. Write the post

Create a file in `content/news/` with a short, lowercase, hyphenated name. The file name is the URL slug. Do not use a slug that equals a category (`releases`, `mojang`, `classic`), because the build rejects it.

```md
---
title: "Short clear title"
description: "One or two sentences. Used in meta tags, cards, and the RSS feed."
date: 2026-12-31
category: releases
image: /img/biomes.jpg
imageAlt: "Describe what the image shows"
author: Mineshaft Team
tags: Minecraft updates, Java Edition
---

One short lead paragraph. Say what happened and when.

## First section

Short paragraphs. Link to the official source inline where it helps.

## Sources

- [Official article title](https://www.minecraft.net/en-us/article/...)
```

Rules for the body:

- Use `##` for section headings. The build makes a table of contents from them.
- Keep it short: about 400 to 800 words for a release post.
- Say what changed and what it means for a player. Do not copy the changelog.
- Put the source links in a "Sources" section at the end. Use the exact official URLs.
- Pipe tables (`| a | b |`) work for simple tables.
- Use `<div class="callout"><strong>Note:</strong> ...</div>` for a note box.
- Add `draft: true` to the frontmatter to keep a file out of the build.
- Allowed images live in `assets/img/` and are used as `/img/<name>.jpg`.

## 6. Check and publish

1. Run `corepack pnpm build` from `repo/`. A bad frontmatter field or a category slug used as a post slug fails the build with a clear error.
2. Open `dist/news/<slug>.html` and check the title, date, table of contents, and links.
3. Read the post once more against the source checklist above.
4. Commit and push to `main`. Vercel deploys it. `/news`, the category page, `/feed.xml`, and the sitemap update on the same build.

## Quick fact-check examples

- Java 26.4 (Deep Freeze): published `12/8/26` on `minecraft.net/en-us/article/minecraft-java-edition-26-4`. It has Ice Caves, Frostbite, the Freezing effect, new block sets, jukebox playlists, and the "Flurry" music disc.
- Bedrock 26.70 (Deep Freeze): published `12/8/26` on the Bedrock changelog page.
- Java 26.4.1 hotfix: published `12/17/26` on `minecraft.net/en-us/article/minecraft-java-edition-26-4-1`. It fixes crashes, Realms issues, and rain in caves in updated worlds.
