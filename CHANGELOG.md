# Changelog

All notable changes to Umamin are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Each release groups its changes under the following sections, in this order, omitting
any that are empty.

- **Added** — new features and capabilities.
- **Changed** — changes to existing behavior.
- **Fixed** — bug fixes.
- **Performance & Cost** — speed, bundle-size, and infrastructure-cost improvements.
- **Security & Privacy** — hardening, access control, and data-exposure fixes.
- **Accessibility** — screen-reader, keyboard, and assistive-technology improvements.
- **SEO** — crawlability, canonicalization, and indexing changes.
- **Deprecated** — features marked for removal.
- **Removed** — features removed.

## [7.29.0] - 2026-12-03

### Removed

- Umamin no longer shows ads.
- Umamin Pro is no longer sold, and the plans page shows only Free and Plus. If your Pro is still active, you keep your badge, your profile theme and posting images without 50 aura until it ends.

## [7.28.0] - 2026-12-03

### Added

- Umamin has a native Android app, rolling out on Google Play in place of the earlier one. It has your inbox, notes, the feed, profiles, chats, groups, streaks, aura and the leaderboard, with push notifications and no ads.
- In the app, you can report an anonymous message, post, comment, note or profile. Moderators review reports from a new Reports tab on the website.
- In the app, Block sender on an anonymous message stops that person from sending you more messages or thread replies. They aren't told, and the block never shows who they are.

### Changed

- Umamin moved to umamin.app. Links to umamin.link, including your umamin.link/to link, open the same page there, and you stay signed in.

## [7.27.0] - 2026-11-27

### Changed

- Umamin is now introduced as a Filipino social media built around anonymity, on the home page, the about page, link previews and the installed app.
- Headings use a new display typeface, Allo.
- The home page opens with a wall of example posts, notes and polls, and Uma now talks you through the drama filter demo. Claiming your link moved to the bottom of the page.

### Fixed

- Your inbox, sent messages, notifications and group invites refresh when you come back to them or reopen the app, so a new message shows up after you tap its notification.
- The notification badge clears once you've seen your notifications, and stays lit if marking them seen didn't go through.
- A reply that arrives while its thread is open is marked read.
- Reacting to a note no longer moves it to the top of Notes or resets its time.
- The unread number on a chat no longer counts your own messages.
- Scrolling loads more posts again after a pull to refresh or after you post while the next page is loading.
- Deleting a post from its own page takes you back instead of leaving the deleted post on screen.
- A reply you typed on one post no longer follows you to the next post you open, and a comment that fails to send stays in the box.
- The Hot feed still loads when its ranking cache is unavailable, and no longer skips a post between pages.
- Signing in, loading pages and posting keep working through a short outage in rate limiting or session renewal.
- Posting with images fails within a few seconds when image storage is down instead of hanging for close to a minute.
- Voting on a poll or following an account that was just deleted shows a clear message instead of an error.
- The reply dialog shows the reason a reply was rejected.
- The push notification switch no longer stays on "Checking notification status…" in browsers that block the app's background worker.
- Profile share images use the heading typeface on the first export.
- Moderators can load more of the review queue after clearing a page, and see an error with a retry when the blocked IP list fails to load.
- Pages and actions no longer fail at random under load.
- A comment you just posted stays after a reload, and a comment you just deleted stays gone.
- Sending a comment while offline keeps what you typed and tells you to send it again once you're back online.
- A post's images and a new profile photo or banner are kept when the save succeeds but the confirmation is lost on the way back.
- Following, commenting on or quoting someone who blocks you at the same moment no longer goes through.
- An open chat lets you send again as soon as you and the other person follow each other again.
- Signing up no longer leaves a taken username behind when the account couldn't finish being created.
- A browser holding an ended session is signed out cleanly instead of keeping the old cookie.
- Following someone from a follower list no longer brings back an old follower count on the profile.
- Streak reminders keep going out when one push service is slow.

## [7.26.0] - 2026-11-16

### Added

- Missed a day? You can restore your streak the next day, and it covers that day too, so your next post can wait until tomorrow. You get 3 restores a month.
- Push notifications remind you at 8pm when your streak ends at midnight, and the next morning when you can restore it. You can turn streak reminders off in settings.

## [7.25.0] - 2026-11-14

### Added

- A leaderboard page shows the top 50 people by all-time aura and by best streak, and where you rank. Open it from the menu or by tapping the aura or streak on any profile.
- A privacy setting hides you from the leaderboard.

### Performance & Cost

- Ads inside the feed and notes load as you scroll toward them, so ads you never reach no longer use your data.

## [7.24.0] - 2026-11-12

### Added

- Settings lists every Google account connected to your profile, and you can disconnect one.

### Fixed

- Cancelling Google sign-in, or a sign-in that expires or fails, returns you to the login page with an explanation instead of a blank page.
- You can sign out on a device whose session already ended, for example after changing your password elsewhere.
- Your follower count and profile edits no longer snap back to their old values for a few minutes after you change them.
- Blocking someone from a chat updates your blocked list, their profile and your inbox right away.
- A poll vote made on a profile no longer disappears when you come back.
- A like or repost no longer shows as done when the request was refused, and no longer flips back while the feed loads more posts.
- A post that fails to send no longer undoes likes you made while it was sending.
- A streak no longer resets when two posts land around midnight.
- A chat message that was delivered no longer stays on "sending" or shows as failed after a brief server hiccup.
- Renewing Pro waits for the new expiry date before the buy button comes back, and the button no longer gets stuck after you press Back on the payment page.

### Performance & Cost

- Likes, comments, votes, follows and messages respond faster.
- Saving a note and deleting posts or comments respond faster.
- Chats, Umamin Chat and Settings load without waiting on an extra check.

### Security & Privacy

- Sign-in, sign-up and anonymous message limits hold when someone rotates through many addresses on one network, and repeated password attempts on one account are slowed down.
- A Google account is connected only when you start from Settings, and a profile can have one. Disconnecting it signs out your other devices.
- Signing out stops push notifications on that device, so the next person using it does not see yours.

## [7.23.0] - 2026-11-11

### Changed

- Hot ranks posts by how many different people like, vote on, comment on or share them. Your own likes, votes, reposts and replies on your post no longer move it up, and each person counts once however many times they comment or quote.

### Security & Privacy

- The automated content checks now send text straight to TypeSafe AI instead of through Vercel's AI Gateway, so one less company handles your posts.

## [7.22.0] - 2026-11-08

### Added

- The streak bolt changes color as a streak grows: orange at 7 days, red at 30 and purple at 90. Your post or note toast tells you when it changes.

### Changed

- When a new version of Umamin is ready, every open tab offers to reload, and a dismissed prompt comes back when you return to the tab.
- After you pay for Pro, the plans page checks for your upgrade on its own and keeps the buy button off until it arrives.

### Fixed

- "Tap to retry" on a chat message that didn't send now sends it again.
- Chats no longer get stuck on "Connecting…" after an update, and a closed chat stays closed when you come back to the tab.
- In Umamin Chat, "typing…" stays up while your match keeps typing.
- Cancelling a new match in Umamin Chat no longer bounces you between screens, and an old "Search again" prompt can't end a chat you're in.
- A send effect cut off when a chat ends no longer plays in your next chat, and "It's mutual!" no longer shows again after a reload.
- Follow and Block show the right state when you had already followed or blocked someone from another tab or device.
- Tapping like, repost or react quickly no longer leaves the wrong state or count.
- Push notifications only show as on when this device can actually receive them, and a failed attempt to turn them off leaves them on instead of half off.
- The composer stays open while your post is sending, so a post that fails keeps your draft.
- Adding a profile song keeps the dialog open until it saves, so a failed save doesn't lose your link.
- A moderator's decision only applies to the version of a note they reviewed, not to a rewrite saved after they loaded it.
- Moderation and group admin buttons stay disabled until their own action finishes.
- A Pro refund that reaches Umamin before its order no longer grants Pro.
- Liking, reposting or reacting to something you already did on another device shows the right count.
- Profiles say "1 Follower" instead of "1 Followers".
- Chat message boxes no longer show a scrollbar before you type.

### Accessibility

- Screen readers announce the push notifications switch in settings by name.

## [7.21.0] - 2026-11-05

### Changed

- Sending an anonymous message on a weak connection retries before it gives up, and the send button shows a spinner while it checks.
- A dropped connection now says "Couldn't reach Umamin. Check your connection and try again." instead of a generic error.
- Polls show their countdown once the page has loaded, and keep it up to date while the page stays open.

### Fixed

- Pages retry a failed load on mobile data before showing an error.
- "Try again" on an error page now reloads the page's data instead of showing the same error.
- A short database hiccup no longer shows an error page. Umamin retries the read once.
- Profiles and other public pages still load when your account details fail to load for a moment.
- After an update, a page left open reloads itself instead of breaking when you navigate.
- Leaving the feed, notes or a profile while it was still loading no longer causes a stutter on Android.
- Ads no longer try to fill the same slot over and over.

### Performance & Cost

- The feed, notes and chat load up to a second faster when they aren't already cached.
- The feed and notes no longer jump down when the ad and announcements appear.
- Profiles load their posts and your follow status with the page, so the Follow button no longer flips after a moment.
- Signed-in pages make fewer database calls before showing the feed.
- Signed-out visitors no longer make an extra account request on every page.
- Error tracking and ads load after the page is ready, and the heading font no longer competes with the page for bandwidth.
- The top and bottom bars use a lighter blur, which scrolls more smoothly on older phones.

## [7.20.1] - 2026-11-05

### Fixed

- Signed-in people on mobile data no longer get "Too many requests" errors because others on the same network are using Umamin at the same time.

## [7.20.0] - 2026-11-05

### Added

- Streaks. Publish a post or share a note on consecutive days, counted in Philippine time, to build a streak. Streaks of 2 days or more show on your profile and next to your name on your posts and notes.
- The note box and the post composer show your current streak and remind you to post on the last day you can keep it going. Anonymous notes and comments don't count toward a streak.

## [7.19.0] - 2026-10-31

### Added

- After you send an anonymous message without an account, the page offers to set up your own link.

### Changed

- The home page headline appears right away instead of fading in, so the page shows its text sooner.

### Security & Privacy

- The privacy policy now covers ads and advertising cookies, how IP addresses are used to stop abuse, push notification data, and the services that process data for Umamin.

### Accessibility

- The anonymous message box has a label for screen readers.
- A profile's name is now the page heading, and a display name made only of invisible characters falls back to the username.

### SEO

- Page titles lead with the page's topic, and the home page title and description say what Umamin does.
- The home, about, profile, post and Umamin Chat pages describe themselves to search engines with structured data.
- Send-a-message pages, and profiles with no bio and no followers, are no longer indexed, so search results point to profiles with something on them.
- Search engines read the home page headline once instead of every rotating word.

## [7.18.0] - 2026-10-30

### Changed

- Umamin Chat avatars are now the same blob creatures you see across Umamin. Your match's avatar shows a dot for online, away or left, and looks thoughtful while they type.
- In Chats, the list shows how many unread messages each conversation has, and a conversation shows a dot on the other person's picture while they're online.

## [7.17.0] - 2026-10-29

### Added

- The scrolling example posts on the home page have a pause button.

### Changed

- Clearing your note now removes it from the notes feed instead of leaving an empty note behind.
- Liking, voting or following the same person again within a few minutes no longer sends them another notification, and a notification counts people instead of repeat actions.
- Back now leaves a live Umamin Chat or a chat conversation instead of bouncing you into it again.
- Chat conversations open full screen, without the app's navigation behind them.

### Fixed

- Chats no longer hang when the connection drops or the server doesn't answer. Loading older messages shows an error you can retry, and a failed action tells you so.
- The unread chats dot no longer counts chats with banned accounts.
- Following someone back unlocks chatting with them right away instead of after a reload.
- If a chat keeps refusing to connect because you have too many tabs open, it now says so instead of retrying forever.
- Umamin Chat tells you when your network is busy and stops retrying after about a minute instead of searching silently.
- A match that fails to start puts both people back in the queue instead of leaving them stuck.
- The typing indicator in chats no longer flickers off while the other person is still typing, and the message box no longer grabs focus on every new message.
- Typing in a chat on iPhone no longer zooms the page.
- Lists keep showing what was already loaded when a background refresh fails, with a button to try again.
- Signing out now tells you when it fails instead of sending you to the login page while still signed in.
- Commenting on a post that was just deleted says the post is gone instead of showing a generic error.
- Deleting a post, comment or note also removes any open disputes about it.
- Moderator decisions on a note no longer move it in the notes feed.

### Performance & Cost

- Following, reposting, liking a comment, voting in a poll and commenting each take one trip to the database instead of several.
- The Hot feed loads its posts and their authors in one query.
- Notifications check blocks and mutes in the same step that saves them.
- Posts with images that fail the image checks are no longer sent to the content classifier, and each account has a cap on how often its content is classified.

### Security & Privacy

- Replying to someone's note can no longer reveal whether they wrote an anonymous note.
- Anonymous messages that insult the recipient are no longer let through because they mention politics.
- Blocking someone now stops them from liking, reposting, quoting or liking the comments of the person who blocked them, so they can't take that person's aura by undoing those actions later.
- Changing your password closes your open chat connections, and a chat connection reconnects at least once an hour so it can't outlive a signed-out session.
- Someone you've unfollowed or blocked no longer sees whether you're online or typing.
- Content covers stay on if our feature flag service is unreachable.
- Umamin Chat limits connections per network more accurately for IPv6, gives shared mobile networks more room, and closes connections that send too many messages.
- The installed app only stores public pages like the home page and About for offline use. Signed-in pages are never saved on the device.
- Viewing posts and profiles without signing in is rate limited.
- Updated a dependency with a known security issue.

### Accessibility

- Settings forms announce errors to screen readers and link each error to its field.
- Animations stop when your device asks for reduced motion.
- Small buttons in chats are easier to tap, and chat messages show their full focus outline.
- The image crop dialog describes what it's for to screen readers.

## [7.16.0] - 2026-10-28

### Added

- Chats let two people who follow each other message privately. Open one from the chat button on a profile, and find all of them in the new Chats tab in your inbox. You'll see when the other person is typing and when they've read your message. You can react, reply, unsend your own messages, and report a message to our moderators. Profile shows a dot when you have unread chats. To meet someone new, the Chats tab links to Umamin Chat.

## [7.15.0] - 2026-10-27

### Added

- A changelog page at umamin.link/changelog lists every release. Open it from Changelog in the site footer or by tapping the version in the account menu.

### Changed

- Anonymous messages and replies can now be up to 2000 characters. Profile questions, posts, comments, and notes keep their 500-character limit.

### Removed

- Group chat is gone. It was already turned off, and its messages are no longer kept. Groups, tags, invites and badges work as before, and old group chat links now open the group page.

## [7.14.0] - 2026-10-24

### Added

- Umamin Chat now shows how many people are online, counting everyone searching or in a chat. You'll see it next to the title on the chat page and while you search for someone. It only shows once at least three people are on.

## [7.13.0] - 2026-10-16

### Added

- Uma now covers posts, comments and notes that look like scams, such as free GCash or load, fake prizes, "see who sent your message" pages, betting promos, or links pretending to be Umamin or a bank. Links in a covered scam stay unclickable even after you view it, and moderators review each one.
- If you turned on Filter hurtful messages, Uma also covers messages that look like scams.

## [7.12.0] - 2026-10-16

### Added

- Umamin Chat is now part of Umamin at umamin.link/chat. Pick an alias and a few interests, get matched with someone who shares one, and chat anonymously. Nothing is saved, and you don't need an account.
- If you're signed in, Chat has its own tab in the bottom bar.
- Umamin Chat games have 24 cards per deck and a new Green or Red Flag deck. You won't get the same card twice in a chat until the deck runs out.
- After both answers are revealed, a game card offers a question you can send with one tap to keep the conversation going.
- When a chat starts, the opener suggestions include one about the interest you share and a button to start a This or That round.

### Changed

- Every Umamin Chat game, send effect and reaction is available from your first message.
- Groups moved from the bottom bar to the account menu. When a group chat has unread messages, your avatar and the Groups item show a dot.
- When a chat ends, you see how many rounds you played and how many answers matched.

### Fixed

- Note cards on Notes no longer have their tilted corners cut off.

### SEO

- Shared links now tell apps the size and description of their preview image, so previews can show the image right away.
- The Umamin Chat page is in the sitemap and has its own title, description and preview image.

### Removed

- The Umamin Chat vibe meter and levels.

## [7.11.0] - 2026-10-14

### Added

- If Uma covers or folds your post, comment or note, tap Ask for review and a moderator will look at it.
- When you're signed in, you can tell a moderator Uma got a cover or fold wrong from its Why? sheet.

### Changed

- Uma now covers sexual harassment, asking minors for photos or video calls, threats to share someone's private photos, and posts telling someone to hurt themselves.
- Uma reads the earlier replies on a post, the question a message answers and a poll's options before it decides, so it catches pile-on replies and leaves alone the answers you asked for.
- Uma's Why? sheet opens in the middle of the screen, so nothing at the bottom of the page covers it.
- Moderators see what a flagged reply or quote responds to, whether its author asked for review, and how many people disagree with Uma.

### Fixed

- Replies and quotes that call out a hurtful post are no longer covered as if they wrote it.
- Uma now covers threats against someone even when they also mention self-harm.
- Insults aimed at someone's @handle are covered even when they mention politics.
- Posts, comments and notes that Uma couldn't check when they went up are checked again within minutes.
- Tapping View or Why? on a covered quoted post shows it in place instead of opening the post.
- A message you reveal in your inbox stays revealed when you open its thread.

### Accessibility

- After you reveal folded or covered content, focus moves to it.

## [7.10.0] - 2026-10-13

### Added

- Meet Uma, the character on folded and covered posts, comments, notes and messages. Tap Why? on any fold or cover to see why Uma hid it and how to read it.

### Changed

- A redesigned home page. Type a username to preview your profile link, try every feature in place, including groups, and see how Uma folds drama.
- Headings across Umamin use a new typeface.

## [7.9.1] - 2026-10-13

### Fixed

- If you post an anonymous note that gets covered, you now see it as written, with a note that others see it covered.
- Covered messages and notes stay covered when you open them to reply.
- A folded comment no longer shows its text in the post author's notifications.

### Security & Privacy

- A sender can no longer put their own text in the question shown above an anonymous message. Only your profile question or your current note appears there.

### SEO

- Covered posts no longer show their text in the page title or in link previews, and search engines don't index them.

## [7.9.0] - 2026-10-13

### Added

- Mute an account to stop seeing its posts, reposts and notes without blocking it. Its comments fold into a single line you can open, it can no longer notify you, and it is never told. Manage muted accounts in Settings, under Privacy.
- Posts, comments and notes that may contain slurs, threats, someone's private details or insults aimed at a person now appear blurred. One tap shows them. If it's your own post, you see it as written, with a note that others see it covered.
- Posts and notes that look like callouts, indirects, gossip or public fights fold into a single line by default. Tap to read one, or turn this off in Settings, under Privacy, with Hide disputes.
- Moderators get a review queue for flagged posts, comments and notes, where they can clear a wrong flag or remove the content.
- Turn on Filter hurtful messages in Settings, under Privacy, to have new anonymous messages checked and covered when they look hurtful. Covered messages still arrive, and you can open them.

### Changed

- Disputes no longer climb to the top of Hot on the strength of their comments and reposts, and blurred posts stay out of Hot.

### Security & Privacy

- The privacy policy now explains the automated content checks, which service runs them, and that private messages are only checked for people who turn the filter on.

## [7.8.1] - 2026-10-02

### Fixed

- Setting a profile photo or banner on Android no longer fails with "Couldn't read this image" after you crop it.
- Pages no longer redraw from scratch while loading on slower phones.

### Security & Privacy

- Closed a flaw that let a crafted link run someone else's script on umamin.link.

## [7.8.0] - 2026-09-20

### Added

- The installed app tells you when a new version is ready and lets you choose when to reload, instead of switching underneath you.
- A notice appears when you lose your connection and clears when you are back online.
- Inbox joined Feed and Notes in the app icon's long-press shortcuts.
- A launch screen for iPhone Air.
- Pull down on the feed or notes in the installed app to refresh them.

### Changed

- The status bar and browser toolbar now follow your light or dark theme instead of staying black.
- The top bar and bottom navigation let content blur through as you scroll.
- Tapping a notification brings you to the app window that is already open instead of opening another one.
- Moving between screens now cross-fades instead of cutting.

### Fixed

- Opening the installed app without a connection shows the offline screen instead of a browser error page.
- The installed app no longer briefly shows the browser header on launch.
- A page left open across a release now recovers on its own instead of failing to load the next screen.
- The offline screen follows your theme, respects the notch, and reconnects by itself.

## [7.7.0] - 2026-09-17

### Fixed

- Deleting your account now tells you when something went wrong instead of signing you out as though it worked, and the groups you belonged to, the polls you voted in, and the posts you quoted keep accurate counts afterwards.
- Quiet mode no longer gets stuck when toggled twice in quick succession.
- The Hot feed now shows its last few posts instead of ending early.
- Deleting, liking, or reposting from a profile now updates that profile's feed immediately.
- Following someone from a followers or following list now updates the counts everywhere they appear.
- Opening a message that could not be marked as read now says so instead of quietly resealing it later.
- Leaving the composer while an image is still uploading now cancels the upload instead of leaving it running.
- Tapping a post whose quoted post has been deleted now opens the post instead of doing nothing.
- Profile pages no longer flicker or briefly show signed-out navigation while loading.
- The installed app no longer keeps a broken page or script cached after a temporary network error.

### Security & Privacy

- Anonymous notes no longer include information that could identify their author.
- Blocking someone now also stops them from commenting on your posts and from triggering notifications to you.
- Umamin pages can no longer be embedded inside other websites.
- Linked-account details in Settings now include only what the page actually displays.
- Changing your password now signs out your other devices reliably, even if the change is interrupted.
- Usernames reserved for moderators can no longer be taken at signup or by renaming.

### SEO

- Profile pages now show the person's display name in the browser tab and in search results.

## [7.6.3] - 2026-09-01

### Fixed

- Copying or sharing a profile or post link now confirms only after the copy or share actually succeeds, and closing the share sheet without sharing is no longer treated as an error.

### Performance & Cost

- Liking and unliking posts completes noticeably faster.
- The feed, post pages, comments, and notes load faster when signed in, and long feeds stay smooth while liking or reposting.
- Group pages show the member list sooner after opening.
- Opening the inbox and message threads takes less server time, and background cleanup jobs no longer scan whole tables — lower database usage overall.

### Security & Privacy

- Hardened cached post responses against crafted links.

## [7.6.2] - 2026-08-26

### Fixed

- Sharing your first note no longer leaves a duplicate copy of it sitting in the notes feed.
- Reacting to a note you just shared no longer fails with an error.

## [7.6.1] - 2026-08-21

### Changed

- Signing up with Google no longer takes your Google profile photo. New accounts start on their default picture, and linking Google to an existing account never changes the photo you already have.
- Removing your profile photo now lives next to the upload button, under Profile Photo in General settings, and puts your default picture back.

### Removed

- "Use Google Photo" is gone from Settings. Upload a photo, or keep the default picture — accounts that already show a Google photo can clear it with Remove photo.
- The "Display Picture" switch is gone from Privacy settings; it only ever deleted an uploaded photo, which Remove photo now does where the photo actually is.

## [7.6.0] - 2026-08-21

### Changed

- Everyone has a default profile picture now: a small coloured character that belongs to your account and appears anywhere you haven't uploaded a photo — your profile, the feed, notes, comments, notifications, follower lists, group members and group chat. It replaces the generic outline and the two-letter initials, it's the same one every time, and it stays yours even if you change your username. Saved post and note images pick it up too.
- Anonymous notes still show the plain outline, so a default picture can never tie one back to an account.

## [7.5.0] - 2026-08-07

### Added

- Umamin Pro is here: a one-time ₱129 purchase that unlocks Pro for 6 months — around ₱21 a month. It's not a subscription, so there's nothing to cancel; buying again stacks another 6 months on top of your remaining time.
- Pro members browse ad-free everywhere.
- Pro members can pick a profile theme: a curated color that restyles their profile page and their anonymous-message page. Picked in Settings; the choice is saved even if Pro lapses and reappears on renewal.
- Pro members get a Pro badge on their profile, colored to match their theme.
- Pro members can post images right away, without reaching the 50 aura requirement.
- Pro includes everything in Umamin+: polls, group creation, and the avatar shine unlock immediately, whatever the account's age.
- The tiers page now has a Pro tab with checkout, your Pro status, and the date your Pro runs until. Payments are handled by Lemon Squeezy; full refunds automatically remove the purchased time.

## [7.4.0] - 2026-08-05

### Added

- Group chat shows a "new messages" button when messages arrive while you're scrolled up — tap it to jump to the latest.
- New notifications are marked with a dot, so you can tell what arrived since your last visit.
- Character counters appear as you approach the length limit in the notes composer, group chat, and the bio and custom message fields in settings.
- The Account and Privacy settings tabs have their own links, so they can be shared and the back button undoes a tab switch.

### Changed

- Tapping a profile picture or @username now opens that profile everywhere — the feed, comments, notes, group member lists, group chat, reaction lists, and follower lists. Previously only the display name was clickable, and in the feed a tap on the avatar opened the post instead.
- Closing the post composer with unsent writing, images, or a poll now asks before discarding the draft.
- Removing a group member, deleting a group chat message, and clearing your note now ask for confirmation first.
- Like, repost, comment, and card-menu controls are easier to tap on phones without the cards getting any taller.
- Tapping the Feed or Notes tab you're already on scrolls the list back to the top.
- The group chat message box grows as you write multiple lines instead of scrolling inside a single-line box.
- Hovering any timestamp now shows the exact date and time, on every card and page.
- The recipient's name on the anonymous send page links to their profile, so you can check who you're writing to.
- Pressing Enter in the song-link dialog attaches the song.

### Fixed

- The comment count beside the comment icon now opens the post, matching the icon next to it.
- Sharing a post now confirms "link copied" on browsers without a share menu; before, it copied silently and looked like nothing happened.
- Replying from the inbox can no longer double-send while the first attempt is still in flight.
- Approving, rejecting, or removing one group member no longer disables the buttons on every other member's row.

## [7.3.0] - 2026-07-29

### Added

- Replies are now conversations. After you reply to an anonymous message, the sender can write back, and the exchange keeps going — no more single-reply dead end. Each conversation lives on its own page, opened from the message card or a notification.
- Message cards show a dot when a conversation has replies you haven't read yet.
- A new notification tells you when the anonymous sender continues a conversation, and reply notifications now take you straight to the conversation.

## [7.2.0] - 2026-07-29

### Fixed

- Opening a group chat directly — from a bookmark, a refresh, or the installed app — no longer shows an error page. It only worked when you navigated there from inside the app.

### Performance & Cost

- Repeat visits are much faster. The app's scripts, styles, and fonts are now stored by your browser and reused instead of being checked with the server on every single page load.
- Going to the feed no longer bounces through a redirect first. This is the page the installed app opens to, so it starts noticeably sooner.
- Text now appears in the right typeface sooner on a first visit, instead of briefly rendering in a fallback font.
- Signed-out visits to the feed, notes, and post pages skip a sign-in check that could never have succeeded, so those pages return sooner.
- Opening a group chat now loads its details, your account, and your membership together rather than one after another.

## [7.1.0] - 2026-07-28

### Added

- Ads can now be switched off for an entire deployment with one build setting. With it off nothing is merely hidden: no ad slots render, no space is reserved where they used to sit, and the ad script is never loaded at all.

## [7.0.0] - 2026-07-28

### Changed

- Umamin has been rebuilt from the ground up and now runs on a global edge network — pages are served from a location near you instead of a single region, so the feed, profiles, and notes start loading sooner wherever you are. Your account, messages, posts, groups, and links all carry over unchanged, and you stay signed in.
- The rebuilt app now serves www.umamin.link directly. No action needed — bookmarks, share links, and the installed app all keep working.
- Public profiles now refresh within minutes for signed-out visitors, instead of up to a week. Your own edits — avatar, banner, group badge — show up right away on a reload.

### Fixed

- Profile links written with an @ in front of the username (`/user/@you`) open the profile again instead of showing "user not found".

### Performance & Cost

- Serving moved to edge infrastructure with usage-based pricing suited to Umamin's traffic, cutting hosting costs substantially without changing what you see.

### Security & Privacy

- Signed-in pages and personal data responses are explicitly marked never-store, so no browser or network cache can hold on to them or show them to someone else on a shared device.
- Blocking an address now reliably sticks when several are blocked in quick succession.

## [6.1.0] - 2026-07-11

### Performance & Cost

- The feed and notes pages load faster and use less data. Signed-in visitors no longer fetch the first page twice, public pages are briefly cached by your browser so reloads and revisits are instant, and scrolling long lists is lighter — links now prepare in the background only when you're about to open one.

### Removed

- The "new posts" pill on the Latest feed. Reopen or refresh the tab to load the newest posts.

## [6.0.1] - 2026-07-10

### Changed

- Group chat is temporarily unavailable while we work on it. Groups, tags, members, and invites are unaffected — opening a group now shows a short notice in place of the chat.

## [6.0.0] - 2026-07-04

### Added

- Umamin for Organizations: a new standalone app for organizations to collect anonymous messages. Share your organization's link and anyone can send you an anonymous message — no account needed.
- A focused dashboard for everything you receive: messages arrive in a grid you can page through, tap any message to read it in full, save one as an image, or delete it.
- One-click sharing: download all your messages — or just the ones you select — as social-ready images in a single step. Choose how they look with a color theme (pick a preset or set your own colors), previewed live so the download matches exactly.
- Invite-only accounts: organizations sign in with a username and password, set a new password on first sign-in, and can edit the prompt shown to senders or pause new submissions anytime from Settings.

### Security & Privacy

- Messages sent to an organization are anonymous — senders are never identified — and are encrypted at rest, the same as direct messages on Umamin.

## [5.26.0] - 2026-06-27

### Changed

- Posting images no longer requires Umamin+ — it now unlocks at 50 aura instead, so anyone can earn their way to it. Aura grows as others like, comment on, repost, quote, and vote on what you share, and when people follow you.

## [5.25.0] - 2026-06-17

### Added

- You can now pin a song to your profile. Add a track from Spotify, Apple Music, SoundCloud, or YouTube Music in Settings and it plays right on your profile with the same tap-to-play card as notes.

## [5.24.0] - 2026-06-15

### Added

- Moderators can now suspend an account. A suspended member is signed out immediately, can't sign back in, and sees a notice explaining the suspension (with its reason) — their existing posts and notes stay visible. A suspension can be lifted at any time.
- A moderator tool to block a specific IP address from Umamin, for abuse that isn't tied to a single account.
- Notes can now carry a song from Apple Music, SoundCloud, or YouTube Music too — not just Spotify. Paste any track link and Umamin detects the platform automatically; it plays inline on your note with the same tap-to-play card.

### Security & Privacy

- A suspended account is turned away at every entry point — page loads, actions, password login, and Google sign-in — and all of its active sessions end the moment it's suspended.

## [5.23.1] - 2026-06-14

### Changed

- In the installed app, the screen no longer pinch-zooms, so taps and scrolling feel more like a native app. Pinch-zoom still works in the browser.

### Fixed

- The song-link box and the reply boxes (on notes and in your inbox) no longer get pushed around by the on-screen keyboard.
- In the installed app, opening the menu after scrolling the feed or notes no longer jitters — its links navigate again instead of getting stuck.

## [5.23.0] - 2026-06-14

### Added

- Notes can now carry a song: paste a Spotify track link when you post a note and it shows up as a tappable player in the feed. Notes can be just a song, just words, or both.

## [5.22.0] - 2026-06-14

### Added

- Content moderation: maintainers can now remove any post, comment, or note that breaks the rules right from its menu, not only their own. Everyone else's menus are unchanged.

## [5.21.0] - 2026-06-14

### Added

- The notifications page now has a one-tap prompt to turn on push notifications — so replies, follows, and messages reach you even when Umamin is closed. Dismiss it once and it won't ask again.

## [5.20.0] - 2026-06-14

### Added

- Push notifications: turn them on from Settings to be notified about replies, new followers, anonymous messages, and group activity even when Umamin isn't open. They're off until you opt in, never show message contents, and keep anonymous messages anonymous. Works on Android and desktop browsers, and on iPhone or iPad once you add Umamin to your Home Screen.

### Fixed

- When Umamin runs as an installed app, the post composer, account menu, and full-screen image viewer no longer overlap the status bar or notch.

## [5.19.0] - 2026-06-13

### Added

- Group chats are now one tap from the main navigation, with a dot that lights up when one of your groups has new messages and clears once you open the room. Your Groups list also gains a chat shortcut on each group.

### Changed

- The Umamin Chat shortcut moved from the navigation bar into your account menu. It stays in the bar when you're signed out.

## [5.18.0] - 2026-06-13

### Added

- Aura: your profile now shows a score that grows as others engage with what you share — liking, commenting on, reposting, quoting, and voting on your posts, plus following you. Engaging with your own content doesn't count, and brand-new accounts don't add to anyone's score yet.

## [5.17.0] - 2026-06-13

### Added

- More ad placements across the site — on the page for sending someone an anonymous message, on profiles above the posts, on the inbox below the Received/Sent tabs, and at the top of Notes above the input box.

### Fixed

- Opening an image now fills the screen as intended, instead of appearing in a smaller centered window.

## [5.16.0] - 2026-06-13

### Added

- Umamin Chat: a shared vibe meter — the ring around your partner's avatar fills as you both talk, play, match answers, and react. Tap it to see your level, progress toward the next one, and the unlock track; level-ups bring a brief shimmer and a toast naming what you unlocked together.
- Umamin Chat: vibe levels unlock things for both of you — Mind Reader mode at level 2, the Hot Takes deck plus a sparkles effect and new reactions at level 3, the Never Have I Ever deck plus a poof effect at level 4, and golden hearts at level 5. Locked items stay visible in the menu with the level that opens them; the basics are never gated.
- Umamin Chat: Mind Reader mode — instead of both answering a card, the dealer answers honestly and the other player predicts their pick. Correct reads get their own score, separate from matched answers.
- Umamin Chat: combo streaks — consecutive matched answers or correct reads build a streak with a flame chip in the header and escalating celebrations; your best combo lands on the receipt.
- Umamin Chat: swap handles after mutual hearts — once you both tap the heart, each of you can drop a handle that's revealed only when both have shared, with a simultaneous card-flip moment. If your partner shares first you're told something is waiting, never what. Handles can still be copied from the ended screen for a minute, then vanish with the chat — and they never appear on receipts.
- Umamin Chat: a warm-up question while you wait — pick a side on the matching screen and your latest pick becomes a ready-made opener once you're matched.
- Umamin Chat: the ended screen now shows an afterglow card with your final vibe level, best combo, and game scores, and the receipt gains vibe level, mind reads, best combo, and stayed-connected lines.

### Changed

- Umamin Chat: the "+" menu is now a bottom sheet on phones, organized into play, next-message, and send-with sections to fit the new decks, mode, and effects.
- Umamin Chat: the header game-score chip moved into the vibe details sheet; a live combo chip takes its place during a streak.
- Umamin Chat: new messages, reactions, interest pills, and the matching screen gained subtle motion; every animation respects your reduced-motion setting.
- Umamin Chat: the receipt image compresses its layout when it carries many stat lines, so the paper never overlaps the logo at the bottom of the card.

## [5.15.0] - 2026-06-12

### Added

- Umamin Chat: reply to a specific message — tap a message and pick Reply next to the reactions; your message is sent quoting the original. Tapping the quote jumps back to the original message, which briefly lights up.
- Umamin Chat: whisper messages — send a secret that arrives blurred, reveals when your partner taps it, and burns away about 10 seconds later for both of you. The text is withheld and later deleted on the server, not just hidden on screen.
- Umamin Chat: send with confetti or hearts — pick an effect from the new "+" button next to the message box and your message lands with a full-screen burst on both sides.
- Umamin Chat: mini-games — deal a "This or That" or "Would You Rather" card from the "+" button. You both pick privately, the answers reveal together, and a score chip in the header tracks how often you match. Every finished round stays in the conversation, so you can scroll back through what you both picked.
- Umamin Chat: share the vibe — when a chat ends, generate a story-size receipt image (avatars, duration, message and reaction counts, shared interests, your game score — never the conversation itself) to post or save.
- Umamin Chat: your invite card — share a story-size card with your avatar and your short umamin.chat link from the lobby. Anyone who opens your link lands directly on you while you're searching, or simply gets matched with someone new if you're not around.
- Share your profile as a story-size card — the share button on your own profile banner now offers "Share your card" (an image with your banner, avatar, name, and your anonymous-message link, ready for stories) alongside a quick copy-link.

### Fixed

- Profile follow buttons now remember when you're already following someone after reloading their profile, instead of showing "Follow" until clicked.
- In the installed app, the top bar no longer covers the page below it — feed posts and the profile banner's buttons are reachable again instead of hidden under the header with no way to scroll up.

## [5.14.0] - 2026-06-10

### Added

- Install Umamin as an app: a polished home-screen experience with a crisp app icon, and long-press shortcuts that jump straight to your feed or notes.
- A branded launch screen when you open the installed app on iOS.
- An "Install" button on the landing page when your browser supports it (with iOS add-to-home-screen guidance).
- A Child Safety Standards page (linked in the footer) describing our zero-tolerance approach to child sexual abuse and exploitation.

### Changed

- The installed app now opens straight to your feed — the marketing landing page no longer shows up inside the app.
- The installed app feels more native: no rubber-band overscroll bounce when you reach the end of a list, and no grey flash when you tap.

### Fixed

- In the installed app, the bottom navigation and top header no longer tuck under the phone's home indicator or notch.
- The app now refreshes to the latest version after an update, instead of occasionally holding on to an older screen.

### Accessibility

- You can now pinch to zoom anywhere in the app.

## [5.13.3] - 2026-06-10

### Changed

- Tidied up the actions on other people's profiles: Message and an overflow menu (Share, Block) now sit at the top of the banner, with Follow as a compact pill just below it — replacing the full-width row of buttons.

## [5.13.2] - 2026-06-10

### Security & Privacy

- Deleting your account now also removes an uploaded banner from storage, the same as your profile photo.

## [5.13.1] - 2026-06-10

### Fixed

- A profile photo with the Umamin+ shine now sits overlapping the banner like every other avatar, instead of dropping below it.

## [5.13.0] - 2026-06-10

### Added

- Profile banners: add a cover image to your profile and frame it just how you want with a built-in crop-and-zoom tool. Your banner shows behind your avatar on your profile and at the top of your inbox, and you can change or remove it anytime from Settings. Free for everyone.
- The same crop-and-zoom tool now applies when you set a profile photo, so you can choose exactly how it's framed instead of relying on an automatic crop.
- A quick edit shortcut on your profile and inbox headers jumps straight to Settings.

### Changed

- Profile photo controls moved from the Privacy tab to General in Settings, alongside the new banner.
- The profile header was refreshed to a cover-photo layout, with your avatar overlapping the banner and the Share button moved up beside the edit shortcut.

## [5.12.0] - 2026-06-09

### Added

- Group chat: members can now message each other inside a group. Open it from the group's page, read the history, and send messages that show up for everyone within a few seconds. Conversations are kept, with scroll-back through earlier messages.
- An unread dot on the Groups page marks groups with new messages, and clears once you open the chat.
- Reply to a specific message (shown as a quote) and @mention members — mentioned members get a notification.
- React to messages with an emoji (❤️ 😂 🔥 😮 👍 😢) — one per message, tap again to remove; reactions show under each message and update live.
- Delete your own messages; group owners can remove any message.

### Security & Privacy

- Group chat is members-only on every read and send — leaving or being removed from a group cuts off access immediately — and messages are encrypted at rest, the same as direct messages.

## [5.11.0] - 2026-06-08

### Added

- Groups: Umamin+ members can create a group with a name, an optional description, a unique 4-character tag, and an icon and color of their choice. Find your groups under Groups on your profile — and anyone can open the Groups page, with a prompt to upgrade if they're not Umamin+ yet.
- Members can wear their group's tag as a small badge next to their name across the feed, posts, notes, and their profile — one badge at a time, switchable anytime. Tapping any badge opens that group's page.
- Groups are private and invite-only. Owners invite people by username, and anyone can request to join from the group's page; the owner approves or declines. Owners can edit their group's name, description, icon, and color, remove members, or delete the group. Notifications cover invites received, join requests, and new members.
- Joining is free for everyone — only creating a group needs Umamin+.
- An account menu, opened from your avatar — quick access to your profile, groups, settings, theme, and sign-out in one place.

### Changed

- Navigation refresh: notifications now live in the bottom bar, your profile, inbox, notifications, and settings open as focused pages with a back button, and the active section is highlighted.
- The landing page has its own streamlined navigation.

### Security & Privacy

- Wearing a group's tag is opt-in and broadcasts your membership on everything you post; joining itself stays private, and the member list is visible only to members. You can stop wearing a tag or leave a group at any time.
- Group tags are checked against reserved and lookalike names to prevent impersonation, and tags can't be changed after a group is created.

## [5.10.0] - 2026-06-08

### Added

- Anonymous messages now arrive sealed. A new message shows as a closed envelope in your inbox — tap to open it and reveal the question and message, with a subtle reveal animation. Messages you received before this update are already open. Whether you've opened a message is yours alone; senders are never told.
- Subtle haptic feedback on supported devices when you open a sealed message, like a post, vote on a poll, or react to a note. Off automatically when your system asks for reduced motion.

### Fixed

- The "developed by" footer no longer overlaps posts while scrolling to the bottom of the feed, profile, and notes lists.

## [5.9.0] - 2026-06-07

### Added

- Poll votes now count toward how a post ranks in the Hot feed, alongside likes, comments, and reposts.

### Changed

- The Hot feed ranks posts with a steadier engagement score: a burst of reactions lifts a post for hours rather than pinning it for days, and each additional reaction adds a little less, so fresh posts keep surfacing.
- Hot now spaces out consecutive posts from the same author throughout the feed.

### Fixed

- Posting and reposting no longer report an error when the "new posts" indicator briefly can't be updated — the post still goes through.

## [5.8.0] - 2026-06-07

### Added

- Polls: Umamin+ members can attach a poll to a post — 2 to 4 options, with the post text as the question, running for a duration you pick (1 hour to 7 days, default 1 day).
- Anyone signed in can vote, one vote per poll, and votes are final. Results appear as percentage bars once you've voted or the poll closes; until then only the options show.
- Poll authors get a "voted on your poll" notification, grouped the same way as likes.
- Quoted posts with a poll show a poll indicator — tap through to the original to vote.

## [5.7.0] - 2026-06-07

### Added

- Blocked words: in Settings → Privacy, list words or phrases you don't want to receive — any incoming anonymous message containing one is quietly discarded, and the sender is none the wiser.
- Block someone straight from their content: posts, comments, and notes by identified users now have a "Block" option in their menu, alongside the existing one on profiles.
- A Blocked Users section in Settings → Privacy lists everyone you've blocked, with a one-tap Unblock. Anyone you blocked in the past appears there too.

### Changed

- Blocking is now managed from profiles, posts, comments, notes, and the new Blocked Users list instead of from individual received messages.
- Save Image on Android now downloads straight to your gallery instead of opening the share sheet; iPhone and iPad keep the share sheet so the image can be saved to Photos.

### Security & Privacy

- Post pages and the post API no longer include non-public account fields of the post's author in their payload.

### Removed

- The "Block" option on received messages. Keeping it would have let your blocked list hint at who sent an anonymous message; use blocked words to filter unwanted messages instead.

## [5.6.0] - 2026-06-06

### Added

- In-app notifications: a bell in the top bar shows when someone likes or comments on your post, follows you, sends you an anonymous message, or replies to a message you sent. The badge counts what you haven't seen (capped at 9+), and the new Notifications page lists everything with links straight to the post, profile, or your inbox.
- Repeat activity on the same post is grouped into a single notification — "Alice and 4 others liked your post" — instead of flooding the list.
- Opening the Notifications page marks everything as seen and clears the badge.

### Security & Privacy

- Anonymous message notifications never reveal the sender — they show only that a message arrived, and never include message content, which stays encrypted.
- Notifications are kept for 30 days and then deleted automatically.

## [5.5.0] - 2026-06-06

### Added

- Quote posts are now real posts: they have their own likes, comments, reposts, and page — and they can carry an image. Quote someone by picking "Quote" on any post; the quoted post appears as a compact card you can tap through.
- You can now quote a post you've also reposted, and quote the same post more than once.
- Pin a post to your profile: pick "Pin to profile" from your post's menu and it stays at the top of your Posts tab with a pin marker. Pinning another post replaces the previous pin; deleting a pinned post unpins it.

### Changed

- Posts now hold up to 4 photos (up from 1) — the feed lays them out in a grid and the full-screen viewer pages between them with swipes or arrow keys.
- Quoting now opens the full composer (with image support for Umamin+) instead of a small caption box.
- Your existing quote reposts have been upgraded into real posts automatically — same text, same timestamps, now with their own engagement.
- If a quoted post is deleted, quotes of it show "This post is unavailable" instead of disappearing.

### Fixed

- Posts, post pages, and quote reposts now show the author's username when they haven't set a display name, instead of an empty space — matching how notes already behave.

## [5.4.0] - 2026-06-05

### Added

- Umamin+: accounts that are a year or older now hold Umamin+ — the avatar shine you already know, plus new perks starting with image uploads.
- Post images (Umamin+): attach a photo to a post on the feed — pick from your gallery, paste, or drag and drop into the composer, with an instant preview, upload progress, retry on failure, and one-tap removal.
- Posts can now be image-only; text is optional when an image is attached.
- Tapping a post's image opens a full-screen viewer — swipe down or press Esc to close.
- Upload your own profile photo from Settings — it's cropped square, compressed on your device, and applied after a preview. Using a connected Google photo still works.

### Changed

- Your profile and inbox now share one flat tab row — Posts, Received, Sent — replacing the nested Messages tabs, and each tab has its own link you can share or return to.
- The profile button in the navigation now opens your profile's Posts tab first; Received and Sent are one tap away.

### Performance & Cost

- Images are compressed on your device before uploading — to a small fraction of their original size — so uploads finish fast even on slow connections and feeds stay light to scroll.
- Post images are served from a dedicated media domain with long-lived caching, and their space is reserved up front so the feed never jumps while they load.

### Security & Privacy

- Compression strips photo metadata (location and other EXIF data) before anything leaves your device.
- Upload size and type are pinned to what the server approved and re-verified when a post is published; deleting a post also deletes its images from storage.
- Changing, hiding, or replacing your profile photo deletes the old uploaded one from storage, and deleting your account removes every photo you've uploaded.

### Accessibility

- The full-screen image viewer is fully keyboard operable (arrow keys, Esc) and upload progress is announced to screen readers.

### Removed

- Gravatar support: profile photos now come from your own uploads or a connected Google account. Existing Gravatar photos keep displaying until you change them.

## [5.3.0] - 2026-06-05

### Added

- Umamin Chat: tap the reactions on a message to see who reacted with what — shown as a dialog on desktop and a bottom sheet on mobile.
- Umamin Chat: when both of you react to a message with the same emoji, it now shows once with a counter instead of repeating.
- Umamin Chat: the reaction picker now highlights the reaction you've already given.

### Changed

- Umamin Chat: reactions are now per person — each of you gets one reaction per message; picking a new emoji replaces your previous one, and picking the same emoji again removes it. Reacting no longer removes your partner's identical reaction.

## [5.2.2] - 2026-06-04

### Added

- Umamin Chat: when your partner switches apps, locks their phone, or loses signal, they now show as "away" instead of the chat abruptly ending — the conversation only ends after they've been gone for a while, and picks right back up when they return.

### Fixed

- Umamin Chat: switching tabs or checking a notification mid-chat no longer ends the conversation within seconds.
- Umamin Chat: a fresh match shows your partner as online while they finish connecting, instead of briefly flashing "away".
- Umamin Chat: closing the tab now reliably tells your partner you've stepped away right away, instead of leaving them seeing "online" for over a minute.
- Umamin Chat: reopening the app while your chat (or your spot in the matchmaking queue) is still alive drops you straight back in, instead of stranding you in the lobby.
- Umamin Chat: long conversations are no longer cut off after 30 minutes with a false "partner left" — only genuinely abandoned chats are cleaned up.
- Umamin Chat: cancelling the partner search now actually removes you from the queue, so strangers stop getting matched with someone who already left — and a closed or backgrounded tab can no longer be matched at all.

### Security & Privacy

- Umamin Chat: online-status heartbeats now require the session's secret and are only accepted from a match's own participants, so a third party can no longer spoof someone else's presence.

## [5.2.1] - 2026-06-04

### Added

- Links and @mentions in notes are now clickable, matching posts and comments — URLs ask for confirmation before taking you off Umamin (with a stronger warning on risky links), and mentions go to the profile.

## [5.2.0] - 2026-06-04

### Added

- React to any note anonymously — a one-tap flame with a public count. Nobody sees who reacted, and reactions reset when a note is rewritten or cleared. Your own note shows how many strangers reacted to it.
- A "Surprise me" shuffle on the notes feed that jumps to a random note and briefly highlights it.

### Changed

- Notes got a personality pass: rotating prompts in the composer, a clearer "as @you / as nobody" anonymous toggle, and friendlier confirmations and empty states.
- Notes now render in the display typeface with a subtle alternating tilt, and anonymous notes are set apart with a dashed border.

### Performance & Cost

- The notes page now ships a static shell with the first page of notes streamed from a shared public cache — sign-in is resolved in the browser, and reacting no longer forces shared feed-cache recomputes. Reaction counts in the feed are eventually consistent within two minutes.

## [5.1.0] - 2026-06-04

### Changed

- The landing page is fully redesigned: an animated decrypting headline, live playable previews of Messages, Notes, Social, and Umamin Chat, a product marquee, and a new footer with product links and a shortcut to send the team anonymous feedback.
- Headings now use the Bricolage Grotesque display typeface, matching Umamin Chat.

### Fixed

- Body text now renders in the intended Geist typeface instead of the system font.
- The top bar's translucent backdrop now spans the full width of wide screens, so content no longer scrolls past its edges unblurred.

## [5.0.4] - 2026-06-04

### Added

- A dismissible Umamin Chat announcement on the feed and notes pages — a quick intro to anonymous, interest-based one-on-one chats with a button to try it.
- The navigation's Umamin Chat button now shows a "new" indicator until you open it for the first time.

## [5.0.3] - 2026-06-03

### Added

- The umamin navigation now has an Umamin Chat shortcut that opens a quick intro with a link to start an anonymous chat.

### Fixed

- In Umamin Chat, the message box no longer jumps to the top of the screen and covers the conversation when the other person starts typing.
- The emoji reaction picker is no longer cut off at the top of a chat — it now stays fully on-screen, flipping below messages near the header.

### Performance & Cost

- Umamin Chat's app-wide rate-limit buckets are now sharded, so high-frequency activity (especially presence heartbeats) no longer contends on a single record and stays reliable under load.

## [5.0.2] - 2026-06-03

### Added

- Umamin Chat can be switched into a maintenance mode that pauses new matches and shows a notice during planned downtime.

### Changed

- Shared links now show a dedicated Umamin Chat preview card.

### Fixed

- Umamin Chat now has a cleanup backstop for stale active matches, so abandoned
  conversations and their sessions cannot remain attached indefinitely if a presence
  reconciliation path is missed.
- Umamin Chat now rejects legacy or mismatched anonymous session credentials instead of allowing a session id alone to access chat state.

### Performance & Cost

- Umamin Chat now applies app-wide Convex rate-limit buckets to matching, sending,
  reactions, typing, and presence heartbeats, adding an aggregate cost brake on top of
  per-session limits.
- Chat cleanup remains paged and scheduled, so large conversations are deleted across
  bounded Convex mutations instead of a single oversized teardown.

### Security & Privacy

- Anonymous chat sessions now use a persisted session secret in addition to the
  session id for Convex queries and mutations.
- Server-side chat input validation now bounds identity fields, interest ids, message
  length, and reaction payloads, and only accepts supported reaction emoji.

## [5.0.1] - 2026-06-03

### Changed

- Umamin Chat's tagline is now "Anonymous conversations with unexpected people" — carried through the lobby, the page title, and link previews.

### Fixed

- On the main platform, ad slots that can't be filled now collapse instead of leaving an empty space.

## [5.0.0] - 2026-06-03

### Added

- Umamin Chat: anonymous, ephemeral one-on-one chat. Pick an alias and a few interests, and get matched with someone who shares one.
- Talk in real time with typing indicators, emoji reactions, and a "stay
  connected" signal; skip to a new match anytime.
- Nothing is saved — conversations disappear the moment they end.

## [4.9.0] - 2026-06-02

### Added

- Share a saved post, message, or note image straight to your device's share sheet,
  including saving it directly to your photo library on iOS and Android.
- Posts now keep the line breaks you write.

### Changed

- Post pages open in a focused view: a top bar with a back button and the post's menu,
  and a reply box pinned to the bottom of the screen.
- Saved images are now exported as a square (1:1) with padding around the card, so they
  are ready to post on social media.
- The center navigation button now opens your inbox (messages) instead of your profile.

### Fixed

- Long links and unbroken text in posts no longer stretch the layout off-screen.

### Security & Privacy

- Links in posts now ask for confirmation before taking you off Umamin, with a stronger
  warning when a link looks risky — for example link shorteners, non-secure (http) links,
  raw IP addresses, or look-alike domains.

## [4.8.0] - 2026-06-01

### Added

- Following feed — signed-in users now get `/feed?sort=following`, showing posts and
  reposts from people they follow using the existing follow graph. No database
  migration required.

### Fixed

- Like, comment-like, and repost counters now update only when the underlying edge was
  actually inserted or removed, closing race conditions that could make counts drift.
- Creating a post no longer optimistically inserts it into the Following timeline unless
  it belongs there.
- Authenticated requests for `sort=following` now return `401` when there is no active
  session instead of silently falling back to Hot.

### Performance & Cost

- Anonymous `/feed` no longer performs server-side session work; the public shell
  prefetches only public Hot/Latest data and resolves the current user on the client.
- Feed query caches are scoped by viewer/public identity, preventing cross-user cache
  reuse while preserving broad feed cache updates.
- Hot feed can use a Redis sorted-set rank cache when it is warm enough, falling back to
  the existing bounded DB ranking path when Redis is unavailable or underfilled.
- Following feed pages are keyset-paginated and cached per viewer using existing tables
  and indexes.

### Security & Privacy

- The public posts API treats `sort=following` as unsupported for anonymous public reads,
  avoiding accidental personalized-feed semantics on the public endpoint.

## [4.7.2] - 2026-06-01

### Fixed

- Posting could hang and time out. The compose button now opens the composer in a
  dialog on the feed instead of a separate page, which resolves it.
- On desktop, the feed/notes navigation icons were hidden behind the header; the
  desktop top bar now shows correctly.

## [4.7.1] - 2026-06-01

### Fixed

- Creating a post (and deleting one) could hang and time out. A post or delete now
  refreshes the feed in the background instead of forcing a blocking full-feed
  recompute, so the action returns immediately.

## [4.7.0] - 2026-06-01

### Added

- Feed sorting — `/feed` now has Hot and Latest modes. Hot is the default discovery
  feed; Latest preserves the chronological posts/reposts timeline at
  `/feed?sort=latest`.
- Mobile compose — a floating compose button on the feed opens a full-screen
  `/compose` page for writing a post, replacing the inline composer at the top of the
  feed.

### Changed

- The default feed now ranks recent posts by time-decayed engagement from likes,
  comments, and reposts, with a small author-diversity pass so one active author is
  less likely to dominate a page.
- Refreshed the `/feed` and `/notes` header into a compact top bar — your avatar
  (left), a centered umamin logo, and the theme toggle (right) — replacing the
  default bar on those pages.

### Performance & Cost

- Hot feed ranking stays globally cacheable: it ranks only a bounded recent candidate
  window, reuses the existing per-viewer overlay, and keeps likes/comments/reposts
  eventually consistent instead of invalidating the whole feed on every interaction.

## [4.6.1] - 2026-06-01

### Added

- Login shows a clear "No account found" message when you sign in with a Google
  account that isn't linked to any Umamin account, instead of silently creating one.

### Changed

- Signing in with Google no longer creates an account automatically. A new account is
  created only when you use **Continue with Google** on the Register page; on Login, an
  unknown Google account is rejected with the message above. Signing in with an
  already-linked account, and linking Google from Settings, are unchanged.

## [4.6.0] - 2026-06-01

Followers/following lists, a unified profile and inbox with Posts/Messages tabs, and
follow/block correctness plus read-endpoint rate limiting.

### Added

- Followers / Following lists — tap the counts on any profile to open a list (drawer on
  mobile, dialog on desktop) with inline Follow/Following and lazy per-tab loading.
  Users you've blocked (either direction) are hidden.
- Unified profile and inbox — a Posts | Messages tab switch on your own profile and
  inbox, so you move between your posts and your messages in one place.
- Your profile is reachable from the nav — a profile entry now takes you to
  `/user/<you>`. The bottom/side nav is auth-aware on public pages too (Profile / Share
  / Settings show when you're signed in).
- Edit profile button on your own profile and inbox card (top-right).

### Changed

- Your own profile shows Edit profile instead of disabled Follow/Message/Block.
- Follower/Following counts are now interactive (open the list).

### Fixed

- Follower/following counts can no longer drift — counters update only when an edge
  actually changes, closing a race where rapid or concurrent follow toggles could
  permanently skew the numbers.
- The nav's "Inbox" entry no longer routes through `/login` to get where you're going.

### Performance & Cost

- Per-viewer profile overlay (is-following / is-blocked / blocked-by) now resolves in
  one query instead of three.
- Followers/following lists are on-demand, cached, and keyset-paginated on existing
  indexes — no new DB cost, no migration.

### Security & Privacy

- Rate-limited every DB-backed read endpoint (per-IP, sliding window) — caps
  cursor-scraping that would otherwise force repeated Turso reads. CDN-cached hits are
  unaffected; only expensive cache-miss requests are throttled. No-ops without Redis
  (local dev).
- Follow respects blocks server-side — you can't follow across a block in either
  direction (was UI-only).
- Blocking severs the follow both ways — a blocked user no longer keeps following you or
  counting toward your followers.

## [4.5.0] - 2026-05-31

A broad pass of correctness, privacy, performance, accessibility, and SEO fixes, plus
the ability to delete your own comments.

### Added

- Delete your own comments — comments you wrote now have an ellipsis menu with a Delete
  option (with confirmation); the post's comment count updates instantly.

### Fixed

- Post-detail header showed the author's join date instead of the post's date (a post
  made today read "2y").
- Like/repost counts could drift permanently when an action was a no-op (already
  liked/removed) or when liking and reposting at the same time.
- Replying to a message no longer reports success when nothing was saved.
- Sharing a note that fails now rolls back the optimistic note.
- Timestamps render safely from API strings (no stray "Invalid Date").

### Performance & Cost

- Per-viewer feed/comment/notes overlays now hit cache reliably (keyed on stable IDs),
  cutting Turso reads.
- Reposts, comment-likes, and blocks no longer invalidate the global feed/comments
  caches.
- Parallelized independent reads (current-user data; message-send checks).
- Smaller feed page size, dropped date-fns locale tables from hot bundles, removed dead
  API routes.

### Security & Privacy

- Quiet mode is enforced on the server, not just hidden in the UI.
- Personalized API responses are marked private (`Cache-Control: private` +
  `Vary: Cookie`) — no cross-user cache bleed.
- Account deletion verifies the confirmation phrase server-side.
- Rate limiting keys on a non-spoofable client IP and logs loudly if Redis is missing in
  production.
- Login no longer reveals which usernames exist via response timing.

### Accessibility

- Inline links and @mentions in posts are now clickable; dialogs, drawers, and icon-only
  buttons have accessible names; standardized on the shared `<Button>` for visible
  keyboard focus; PWA launches to a public route.

### SEO

- Per-route canonical URLs (replacing a single global canonical that flagged every page
  as a homepage duplicate); relative OG URLs; `noindex` on auth/utility/missing pages;
  cleaned-up sitemap.

## [4.4.0] - 2026-05-31

Umamin Social / feed improvements — making the feed feel alive and smooth, fixing real
bugs, and a big cost win on the logged-in path.

### Added

- Profile feed — a user's posts now show on their profile (`/user/[username]`).
  Previously every profile was a dead end.
- "New posts" indicator — the feed surfaces a pill when new posts arrive; tap it to jump
  to the top and load them, without a full page reload.
- Clickable content — URLs, `@mentions`, and `#hashtags` in posts and comments are now
  links (mentions go to the profile).
- Tap-to-open — the whole post card opens the thread, not just the small comment icon.

### Fixed

- Comments no longer overlap each other when they have different lengths
  (virtualized-list measurement fix).
- Like / repost state no longer flickers or reverts mid-action, and the repost count no
  longer occasionally goes off by one.
- A rate-limited or failed like/repost/follow/block/clear no longer shows a false
  success — it now surfaces the real error and rolls back.
- Links no longer capture trailing punctuation (e.g. a period right after a URL stays
  out of the link).
- `/social` no longer shows placeholder/sample posts (redirects to the live feed; only
  shows a "Coming soon" screen when under maintenance).
- Avatars load lazily and don't leak the page URL to the avatar host; timestamps now
  show the exact date on hover.

### Performance & Cost

- Session caching (Redis) — logged-in browsing/scrolling no longer hits the database to
  validate your session on every request; collapses a whole scroll session into a single
  read.
- Lighter pages — the screenshot/"save image" library (~212KB) is no longer bundled
  upfront; it loads on demand, shrinking the feed/profile/chat JS.
- Smoother scrolling — less off-screen rendering in the virtualized lists.

### Security & Privacy

- Changing your password now signs you out on every other device, and deleting your
  account immediately invalidates all of its sessions (no lingering access).

### Accessibility

- Like / repost / comment buttons now have proper labels and pressed-state for screen
  readers.

## [4.3.0] - 2026-05-31

Cost-efficiency and security hardening pass for the Vercel-hosted stack — rate limiting,
Turso query cost, and a set of audit-driven correctness and security fixes.

### Fixed

- Notes created in-app had a `NULL updated_at`, which sank them in the notes feed and
  produced broken pagination cursors — now set on insert, backfilled for existing rows,
  and the cursor is hardened.
- Account deletion no longer leaves other users' follower/like/comment/repost counts
  inflated (decremented in a transaction before the cascade).
- Rate-limited or failed like / repost / follow / block / clear-note actions no longer
  show a false success — the optimistic UI rolls back and surfaces the real error.
- Message content is encrypted only after the block check (no wasted work on blocked
  sends).
- Whitespace-only notes are now rejected.

### Performance & Cost

- Bounded the public feed query so a cache miss reads about one page per table instead of
  scanning every post and repost; added the supporting `post_repost(created_at, id)`
  index (removes a full-table scan and temp sort on the hottest path).
- Stopped invalidating the whole feed cache on every like and comment (counts are
  eventually consistent within the cache window).
- Dropped a redundant `oauth_account` index; added a `session(user_id)` index.
- `modern-screenshot` (~212KB) is now loaded on demand — no longer shipped in the
  feed/profile/chat client bundles.

### Security & Privacy

- Server-side rate limiting (Upstash) across every mutating/expensive endpoint: auth
  (login, signup, password change, account deletion, Google OAuth callback), message send
  and reply, and all authenticated writes (posts, comments, likes, reposts, follows,
  blocks, notes, settings, avatar, Gravatar lookup). Keyed by user for authenticated
  actions and by IP for credential/anonymous ones. No-ops automatically when Redis isn't
  configured.
- Avatar URL validation — values are stored and rendered as a raw `<img src>` for all
  viewers, so they're now restricted to an https + Gravatar/Google host allowlist (blocks
  tracking-beacon and arbitrary-image injection).
- Sessions are revoked on password change (the current device is re-issued a fresh
  session).
- Gravatar lookup now requires a session and has a request timeout.
- Google OAuth callback hardened: account link/creation wrapped in transactions, existing
  avatars no longer overwritten on link, ID-token picture claim validated, profile cache
  invalidated on link.
- Restored a Content-Security-Policy (Report-Only for now).
- Stopped logging raw errors that could contain usernames or token internals.
- Added a daily cron that prunes expired sessions.

[7.29.0]: https://github.com/omsimos/umamin/compare/v7.28.0...v7.29.0
[7.28.0]: https://github.com/omsimos/umamin/compare/v7.27.0...v7.28.0
[7.27.0]: https://github.com/omsimos/umamin/compare/v7.26.0...v7.27.0
[7.26.0]: https://github.com/omsimos/umamin/compare/v7.25.0...v7.26.0
[7.25.0]: https://github.com/omsimos/umamin/compare/v7.24.0...v7.25.0
[7.24.0]: https://github.com/omsimos/umamin/compare/v7.23.0...v7.24.0
[7.23.0]: https://github.com/omsimos/umamin/compare/v7.22.0...v7.23.0
[7.22.0]: https://github.com/omsimos/umamin/compare/v7.21.0...v7.22.0
[7.21.0]: https://github.com/omsimos/umamin/compare/v7.20.1...v7.21.0
[7.20.1]: https://github.com/omsimos/umamin/compare/v7.20.0...v7.20.1
[7.20.0]: https://github.com/omsimos/umamin/compare/v7.19.0...v7.20.0
[7.19.0]: https://github.com/omsimos/umamin/compare/v7.18.0...v7.19.0
[7.18.0]: https://github.com/omsimos/umamin/compare/v7.17.0...v7.18.0
[7.17.0]: https://github.com/omsimos/umamin/compare/v7.16.0...v7.17.0
[7.16.0]: https://github.com/omsimos/umamin/compare/v7.15.0...v7.16.0
[7.15.0]: https://github.com/omsimos/umamin/compare/v7.14.0...v7.15.0
[7.14.0]: https://github.com/omsimos/umamin/compare/v7.13.0...v7.14.0
[7.13.0]: https://github.com/omsimos/umamin/compare/v7.12.0...v7.13.0
[7.12.0]: https://github.com/omsimos/umamin/compare/v7.11.0...v7.12.0
[7.11.0]: https://github.com/omsimos/umamin/compare/v7.10.0...v7.11.0
[7.10.0]: https://github.com/omsimos/umamin/compare/v7.9.1...v7.10.0
[7.9.1]: https://github.com/omsimos/umamin/compare/v7.9.0...v7.9.1
[7.9.0]: https://github.com/omsimos/umamin/compare/v7.8.1...v7.9.0
[7.8.1]: https://github.com/omsimos/umamin/compare/v7.8.0...v7.8.1
[7.8.0]: https://github.com/omsimos/umamin/compare/v7.7.0...v7.8.0
[7.7.0]: https://github.com/omsimos/umamin/compare/v7.6.3...v7.7.0
[7.6.3]: https://github.com/omsimos/umamin/compare/v7.6.2...v7.6.3
[7.6.2]: https://github.com/omsimos/umamin/compare/v7.6.1...v7.6.2
[7.6.1]: https://github.com/omsimos/umamin/compare/v7.6.0...v7.6.1
[7.6.0]: https://github.com/omsimos/umamin/compare/v7.5.0...v7.6.0
[7.5.0]: https://github.com/omsimos/umamin/compare/v7.4.0...v7.5.0
[7.4.0]: https://github.com/omsimos/umamin/compare/v7.3.0...v7.4.0
[7.3.0]: https://github.com/omsimos/umamin/compare/v7.2.0...v7.3.0
[7.2.0]: https://github.com/omsimos/umamin/compare/v7.1.0...v7.2.0
[7.1.0]: https://github.com/omsimos/umamin/compare/v7.0.0...v7.1.0
[7.0.0]: https://github.com/omsimos/umamin/compare/v6.1.0...v7.0.0
[6.1.0]: https://github.com/omsimos/umamin/compare/v6.0.1...v6.1.0
[6.0.1]: https://github.com/omsimos/umamin/compare/v6.0.0...v6.0.1
[6.0.0]: https://github.com/omsimos/umamin/compare/v5.26.0...v6.0.0
[5.26.0]: https://github.com/omsimos/umamin/compare/v5.25.0...v5.26.0
[5.25.0]: https://github.com/omsimos/umamin/compare/v5.24.0...v5.25.0
[5.24.0]: https://github.com/omsimos/umamin/compare/v5.23.1...v5.24.0
[5.23.1]: https://github.com/omsimos/umamin/compare/v5.23.0...v5.23.1
[5.23.0]: https://github.com/omsimos/umamin/compare/v5.22.0...v5.23.0
[5.22.0]: https://github.com/omsimos/umamin/compare/v5.21.0...v5.22.0
[5.21.0]: https://github.com/omsimos/umamin/compare/v5.20.0...v5.21.0
[5.20.0]: https://github.com/omsimos/umamin/compare/v5.19.0...v5.20.0
[5.19.0]: https://github.com/omsimos/umamin/compare/v5.18.0...v5.19.0
[5.18.0]: https://github.com/omsimos/umamin/compare/v5.17.0...v5.18.0
[5.17.0]: https://github.com/omsimos/umamin/compare/v5.16.0...v5.17.0
[5.16.0]: https://github.com/omsimos/umamin/compare/v5.15.0...v5.16.0
[5.15.0]: https://github.com/omsimos/umamin/compare/v5.14.0...v5.15.0
[5.14.0]: https://github.com/omsimos/umamin/compare/v5.13.3...v5.14.0
[5.13.3]: https://github.com/omsimos/umamin/compare/v5.13.2...v5.13.3
[5.13.2]: https://github.com/omsimos/umamin/compare/v5.13.1...v5.13.2
[5.13.1]: https://github.com/omsimos/umamin/compare/v5.13.0...v5.13.1
[5.13.0]: https://github.com/omsimos/umamin/compare/v5.12.0...v5.13.0
[5.12.0]: https://github.com/omsimos/umamin/compare/v5.11.0...v5.12.0
[5.11.0]: https://github.com/omsimos/umamin/compare/v5.10.0...v5.11.0
[5.10.0]: https://github.com/omsimos/umamin/compare/v5.9.0...v5.10.0
[5.9.0]: https://github.com/omsimos/umamin/compare/v5.8.0...v5.9.0
[5.8.0]: https://github.com/omsimos/umamin/compare/v5.7.0...v5.8.0
[5.7.0]: https://github.com/omsimos/umamin/compare/v5.6.0...v5.7.0
[5.6.0]: https://github.com/omsimos/umamin/compare/v5.5.0...v5.6.0
[5.5.0]: https://github.com/omsimos/umamin/compare/v5.4.0...v5.5.0
[5.4.0]: https://github.com/omsimos/umamin/compare/v5.3.0...v5.4.0
[5.3.0]: https://github.com/omsimos/umamin/compare/v5.2.2...v5.3.0
[5.2.2]: https://github.com/omsimos/umamin/compare/v5.2.1...v5.2.2
[5.2.1]: https://github.com/omsimos/umamin/compare/v5.2.0...v5.2.1
[5.2.0]: https://github.com/omsimos/umamin/compare/v5.1.0...v5.2.0
[5.1.0]: https://github.com/omsimos/umamin/compare/v5.0.4...v5.1.0
[5.0.4]: https://github.com/omsimos/umamin/compare/v5.0.3...v5.0.4
[5.0.3]: https://github.com/omsimos/umamin/compare/v5.0.2...v5.0.3
[5.0.2]: https://github.com/omsimos/umamin/compare/v5.0.1...v5.0.2
[5.0.1]: https://github.com/omsimos/umamin/compare/v5.0.0...v5.0.1
[5.0.0]: https://github.com/omsimos/umamin/compare/v4.9.0...v5.0.0
[4.9.0]: https://github.com/omsimos/umamin/compare/v4.8.0...v4.9.0
[4.8.0]: https://github.com/omsimos/umamin/compare/v4.7.2...v4.8.0
[4.7.2]: https://github.com/omsimos/umamin/compare/v4.7.1...v4.7.2
[4.7.1]: https://github.com/omsimos/umamin/compare/v4.7.0...v4.7.1
[4.7.0]: https://github.com/omsimos/umamin/compare/v4.6.1...v4.7.0
[4.6.1]: https://github.com/omsimos/umamin/compare/v4.6.0...v4.6.1
[4.6.0]: https://github.com/omsimos/umamin/compare/v4.5.0...v4.6.0
[4.5.0]: https://github.com/omsimos/umamin/compare/v4.4.0...v4.5.0
[4.4.0]: https://github.com/omsimos/umamin/compare/v4.3.0...v4.4.0
[4.3.0]: https://github.com/omsimos/umamin/compare/v4.2.1...v4.3.0
