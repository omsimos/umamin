# Google Play listing

Drafts for the Play Console, for the `link.umamin.app` listing ("Umamin:
Anonymous Messages"). The native app replaces the PWABuilder app on that
listing, so these answers replace the old ones. Check each answer against
`apps/web/src/markdown/privacy.mdx`. The privacy policy is the source of
truth, and the two must agree.

## Store listing

**App name** (30 characters at most): Umamin: Anonymous Messages

**Short description** (80 characters at most):

> Get honest anonymous messages, share notes and keep up with friends.

**Full description:**

> Umamin is a Filipino social app built around anonymity. Share your link and
> get anonymous messages from anyone, then reply to them in a private thread.
>
> Post on the feed, share a note with a song, and follow your friends. Chat
> with people who follow you back. Keep a daily streak, earn aura when people
> like and comment on your posts, and see where you rank on the leaderboard.
> Join a group and wear its tag next to your name.
>
> You decide what reaches you. Pause new messages with quiet mode, block words
> and phrases, and let Uma, our automated content check, cover messages that
> look hurtful. Report anything that breaks the rules. Block an anonymous
> sender without finding out who they are, and they aren't told.
>
> The app has no ads.

## Data safety

Play counts data the app sends off the device, including to our own servers.
Service providers that process data for us (Cloudflare, Turso, Expo, Google
and Apple for push, PostHog, TypeSafe AI) don't count as sharing.

**Does the app collect or share user data?** Yes, it collects data. It shares
none.

**Is all collected data encrypted in transit?** Yes. Every request uses HTTPS.

**Can users request that their data be deleted?** Yes. Settings has Delete
account in the app and on the website. The web URL for deletion requests is
`https://www.umamin.link/settings`, which asks the person to sign in first.

| Data type | Collected | Required | Purposes |
| --- | --- | --- | --- |
| Personal info: Name | Yes | Optional (display name) | App functionality |
| Personal info: Email address | Yes | Optional (Google or Apple sign-in only) | App functionality, Account management |
| Personal info: User IDs | Yes | Required (username and account ID) | App functionality, Account management |
| Photos | Yes | Optional (profile picture, banner, post images) | App functionality |
| Messages: Other in-app messages | Yes | Optional (anonymous messages, replies, chats) | App functionality |
| App activity: Other user-generated content | Yes | Optional (posts, comments, notes, reports) | App functionality, Fraud prevention, security and compliance |
| App activity: App interactions | Yes | Optional (likes, follows, votes, reactions) | App functionality |
| App info and performance: Diagnostics | Yes | Required (server error reports with the account ID) | App functionality |
| Device or other IDs | Yes | Optional (push token, only with notifications on) | App functionality |

Not collected: location (IP addresses are used only for rate limits and abuse
blocks, never to locate anyone), financial info (the app sells nothing), health,
contacts, calendar, audio, files, web browsing and installed apps.

"Optional" means a person can use Umamin without giving it. A display name,
photos and content are things people choose to add.

## Content rating

Answers for the IARC questionnaire. The app has no violence, sexual content,
gambling or drugs of its own. What matters is that people interact:

- Users can interact or exchange content with each other: **Yes** (anonymous
  messages, chats, posts and comments).
- Users can share their location with others: **No**.
- The app allows purchases of digital goods: **No**.
- The app has unrestricted internet access: **No** (links open in the browser
  after a warning).

## Target audience

This needs a decision before submitting. If the target age groups include
anyone under 13, the app falls under the Families policy, which an app built
on anonymous messages from strangers can't meet. Choose 13 and over at the
youngest. If the listing includes 13 to 17, Play reviews it as reaching
teens, so keep reporting, blocking and the content checks prominent in the
review notes.

## Review notes

Give reviewers a test account with a few received messages, and say:

- Anonymous messages come from the person's public link (`umamin.link/to/<username>`).
- The menu button (three dots) on any message, post, comment, note or
  profile has Report, and a received message's menu has Block sender. A
  received message also opens its menu on a long press.
- Settings, Privacy has quiet mode, blocked words and the hurtful-message
  filter.
