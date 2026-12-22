# Writing guide

A short guide for writing and publishing articles on the Elivatr blog. No technical knowledge needed. Everything you do is saved as a **draft** first. Nothing appears on the website until you press **Publish**.

## 1. Sign in

1. Go to **your-site-address/admin/login** (for example `https://elivatr.com/admin/login/`).
2. Enter your email and password and press **Sign in**.
3. You land on **Posts**, the list of all articles. The tabs are **All**, **Drafts**, **Published** and **Trash**. There is a search box above the list.

If you are signed out while writing (for example the session expired), a notice says your text is safe in this browser. Open **Sign in again** and sign in; it saves by itself afterwards.

## 2. Write a post

1. On **Posts**, press **New post**.
2. Click **Title** at the top and type the title.
3. Click below it and just type. Press **Enter** to start a new paragraph.

You can undo and redo with the arrow buttons at the left of the toolbar (or Ctrl/⌘+Z).

## 3. The toolbar

Select some words, then use the toolbar above the page. Hover over a button to see its name.

- **Text style**: Title, Heading, Subheading, Minor heading, Body, Small, Quote. Use headings to break long articles into sections.
- **Font**: Hanken Grotesk, Bricolage Grotesque, Source Serif, Inter, JetBrains Mono, Bitter. Pick one for the selected words only.
- **Size**: choose from 10 to 72 (or type a number).
- **B**, *I*, U, S: bold, italic, underline, strikethrough.
- **Colour**: text colour. **Highlight**: marker colour behind the words (lime, yellow, peach, pink, sky, lilac).
- **Alignment**: left, centre, right, justify.
- **Lists**: bulleted and numbered. **Quote** turns a paragraph into a pull-quote.
- **Link** (or Ctrl/⌘+K): select words, press Link, paste the address, apply. Choose **Remove link** to undo it.
- **Indent / Outdent**: move a paragraph in or out (Tab and Shift+Tab). To leave the editor with the keyboard instead, press Esc and then Tab.
- **Line spacing**: tighter or looser lines (1 to 2.5).
- **Clear formatting**: removes fonts, sizes and colours from the selection.

On a phone or a narrow window, the less-used tools are behind the **More tools** button.

## 4. Pasting from Word or Google Docs

Just paste (Ctrl/⌘+V). Headings, bold, italics, lists, links and tables come across. Odd fonts and colours that this site does not offer are tidied up, and **pictures inside pasted text are not carried over**: add photos with the **Photo** button instead (next section). Check the result and use **Clear formatting** if something looks off.

## 5. Add photos and videos

Three ways, all the same result:

- Click where you want it, then press **Photo** or **Video** in the toolbar and choose a file.
- **Drag** a file from your computer into the article and drop it where the red line shows.
- **Paste** a copied image.

If you click in the middle of a sentence, the sentence is split and the picture goes between the two halves.

Photos can be JPEG, PNG, WebP, AVIF or GIF (up to 20 MB). Videos can be MP4 or WebM (up to 500 MB). A progress bar shows while it uploads; **Cancel** stops it. If an upload fails, you get a message and a **Retry** button; your text is not affected. The **Publish** button waits until every upload has finished.

## 6. Resize and place media

Click a photo or video. A panel appears next to it (at the bottom on a phone).

- **Resize by dragging** any corner or side handle. The size is shown while you drag.
- **Or type a number** in the width (and height) box. Use the **px / %** switch: *px* is a fixed size in pixels, *%* is a share of the article column (43% = a bit under half the column width).
- **Lock** (aspect ratio) is on by default: width and height change together so the picture is never squashed. Switch it off to set both freely; then choose **Crop** (fills the frame, cutting the edges; move the focus sliders to choose what stays visible) or **Contain** (shows the whole picture inside the frame).
- **Fit** makes it 100% of the column. **Reset** returns to the original size (or the column width, if it is larger).
- **Align**: left, centre or right. **Wrap**: with left or right alignment, turns it into a picture with text flowing around it. On phones, wrapped pictures sit on their own line.
- **Block / Inline**: *Block* is its own paragraph; *Inline* sits inside a line of text like a big letter.

### Caption, alt text, poster, captions file

- **Caption**: type under the picture in the panel (or click the caption area). It shows below the media for visitors.
- **Alt text** (photos): a short description for people who cannot see the image and for search engines, e.g. "Whisky bottle with a gold label on a table". A yellow warning and **Alt?** mark show while it is empty. Please fill it in.
- **Video poster**: the still picture shown before play. Upload one in the panel.
- **Captions file**: for subtitles, upload a `.vtt` file, set its language and label (for example "English"). Visitors can switch it on in the video player.
- **Replace** swaps the file but keeps the size and position. **Remove** deletes the media from the article.

Videos never start by themselves; visitors press play.

## 7. Move media

- **Drag**: pick it up by the grip (the dotted handle on the media), drag it above or below a paragraph and drop at the red line.
- **Keyboard / buttons**: select it and press **Up** or **Down** in the panel (or Alt+↑ / Alt+↓).

## 8. Saving

The editor saves automatically about a second and a half after you stop typing, when you click away, and when you close the tab. The status near the top tells you:

- **Unsaved changes** / **Saving…** / **Saved**
- **Offline — retrying**: no connection; keep writing, it will save when it is back (a copy is also kept in your browser).
- **Save failed**: it will retry; copy your text if the problem stays.
- **Signed out — not saved yet**: sign in again (see above).

You can also press **Save** (Ctrl/⌘+S) to save right now and keep a restore point in History.

**Conflict.** If the same post was changed in another tab or on another device, a box says *This draft was changed somewhere else*. Nothing you typed is lost. Choose **Load latest** (take the other version), **Keep mine** (overwrite it with what you have), or **Copy my version** (keep your text on the clipboard first).

**Revisions.** Open **History** to see earlier versions (automatic ones, your saves, and each publish; the one that is live is marked). Click one to read it, then **Restore** to bring it back as your current draft. Your current draft is kept in History first, and restoring never publishes anything.

## 9. Settings panel

Open **Settings** to set:

- **Cover image**: the main picture on the blog list and top of the article (add alt text too).
- **Author**: shown under the title (defaults to you).
- **Category** (pick or create) and **Tags**.
- **Publish date**: leave empty to use the moment you publish. An older date keeps old posts in order.
- **Excerpt**: the short summary shown on the blog list. If empty, the first ~30 words are used.
- **Slug**: the last part of the web address. It is made from the title; changing it on a live post only takes effect at the next **Update**, and the old address redirects to the new one.
- **SEO**: a title and description for Google, a canonical address and a social-share image. Leave blank to use the post's own title and excerpt. A field with a problem (for example a slug that is already used) shows a message and is not saved; your text still saves.

## 10. Preview, publish, update, unpublish

- **Preview** opens a new tab showing the article exactly as visitors will see it, with a **Desktop / Phone** switch. Only you can see it.
- **Publish** makes it live on the website, on the blog list and on the homepage (the newest post appears there). The button is greyed out, with a reason, while uploads are still running or a conflict is waiting.
- After a post is live, the button says **Update**. You can keep editing and saving the draft; **visitors keep seeing the old version until you press Update.**
- **Unpublish** (in Settings → Status) takes it off the website at once (visitors get "page not found"). The draft stays in your list.
- **Move to trash** removes it from view; open the **Trash** tab and press **Restore** to bring it back as a draft, or **Delete permanently** (asks twice) to erase it for good.

## 11. What visitors see

Published posts are at `/<slug>/`, listed on `/blog/`, in the author, category and tag pages, and in the sitemap. The newest post is shown on the homepage. They see only the published version: the title, cover, text, photos and videos at the sizes and positions you chose, captions, and the author and date. They never see drafts, previews or your admin pages, and search engines are told not to index those.
