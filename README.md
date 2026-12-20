# locket

```
  [Bastion]  locket  v1.0.0

           Your passwords, locked with
           one master password.
```

**locket keeps all your passwords, locked with one master password, and makes them easy to use.**
Copy a password with one click (it clears itself off the clipboard), make strong new ones, see
2-step codes, and find out which passwords are weak, used twice, or leaked. Unlock with Touch ID on a Mac, or Windows Hello (your face, fingerprint or PIN) on Windows.

Bastion the armadillo potters about the desert at the bottom of the window, and curls up into a ball
when locket locks.

## Get it

With [pca](https://github.com/dpatel7-dev/Project-CLI-Access): open pca, pick **locket**, press **I**. Or:

```sh
curl -fsSL https://djp7.pythonanywhere.com/locket/install.sh | sh
```

Then type `locket` and make your vault. For the menu bar armadillo, the side panel (**⌃⌥L**) and
Spotlight, run once: `locket on`.

## Using it

| To | Do this |
| --- | --- |
| Start | Make your **master password**: long, used nowhere else, written down somewhere safe at home |
| Bring in your old passwords | **Bring passwords in**: step-by-step for Chrome, Safari, Firefox, Bitwarden and others. Then delete the exported file |
| Add one | **Add** (⌘N): the website, your username, the password. **Make one for me** makes a strong one |
| Use one | Search (⌘F), then **Copy** the username and password. Return in the search box copies the first one's password |
| Quickly, from anywhere | Click the **armadillo in the menu bar** (or ⌃⌥L) for the side panel |
| See them by account | **Accounts**: every email or username you sign up with, and the logins that use it |
| Fill in passwords on websites | **locket in Chrome** (below): your logins drop down under the boxes, like Chrome's own |
| 2-step codes | Paste a website's 2-step key in **2-step key**, and locket shows the 6-digit codes |
| Make a password | **Make a password**: random characters, or words that are easy to type |
| Check your passwords | **Check-up**: leaked, used more than once, easy to guess |
| Lock it | **Lock** (⌘L). It also locks itself after 15 quiet minutes |
| From Terminal | `locket get github` copies a password; `locket make` makes one |
| Something doesn't work | `locket doctor` |

### How your passwords are locked

- Your master password goes through **scrypt** (about 128 MB of memory and half a second per try, so
  guessing it takes a very long time, even for powerful computers). That makes the key to a random
  vault key, which locks your passwords with **AES-256-GCM** (which also notices if anyone changed the
  file).
- Your master password is never saved. Without it, `~/.locket/vault.json` is just noise.
  **If you forget it, nobody can get your passwords back**, not even locket.
- While locket is unlocked, the vault key is only in the memory of locket's background part, and
  passwords only reach the window one at a time, when you ask to see or copy one.
- Copied passwords are marked as secret, so clipboard keepers (like magpie) don't keep them, and
  they're wiped from the clipboard after 30 seconds.

### locket in Chrome

A small Chrome extension that comes with locket. On a website, click the username or password box
and your saved logins drop down; pick one and it's filled in. On sign-up pages it offers a strong
password. After you sign in or sign up, it asks **Save this password in locket?** (or **Update**
when the password changed).

Set it up once: in locket, open **locket in Chrome** and follow the six steps (or run
`locket chrome`). It goes into Chrome with **Load unpacked**, so Chrome needs Developer mode; on a
school-managed Chrome that may be switched off, and then it can't be added.

It only talks to locket on this computer, with a key it got when you typed the code from locket.
It only fills in passwords on secure (https) pages, only for the website each login was saved for
(a login for `accounts.google.com` shows on `mail.google.com`, never on look-alike sites), and
Chrome tells it which website a page is on, so a page can't ask for another site's passwords.

### Touch ID

Turn it on in **Settings**. It's Apple's own check (LocalAuthentication, the one that unlocks your
Mac), so a photo or a video can't fool it, and your fingerprint never leaves the Mac's security
chip. On Macs without Touch ID it asks for your Mac's password. For this, locket keeps the vault key
in your Mac's login Keychain and only takes it out after Touch ID says it's you. That keeps out
anyone at your Mac who isn't you; it doesn't stop a program you run yourself from reading your
Keychain. If that worries you, leave Touch ID off. `locket touchid off` turns it off.


### Windows Hello

On Windows, **Settings › Unlock with Windows Hello** does the same with your face, fingerprint or
PIN: Windows' own check, the one that signs you in, so a photo can't fool it. locket keeps the vault
key locked with your Windows sign-in (Windows' Data Protection, in `~/.locket/hello.key`) and only
unlocks it after Windows Hello says it's you. Set Windows Hello up first in Settings › Accounts ›
Sign-in options. `locket hello off` turns it off.

Passwords you copy on Windows stay out of Windows' clipboard history (Windows + V), the cloud
clipboard and clipboard managers, and are wiped after a while, like on a Mac.
### The leak check

**Check-up › Check for leaks** compares your passwords with billions of leaked ones, using
[Have I Been Pwned](https://haveibeenpwned.com/Passwords). Your passwords never leave your computer:
only the first 5 characters of each one's SHA-1 fingerprint are sent, and the rest is compared here.

## Where things are

Your locked vault is `~/.locket/vault.json` (the previous version is kept as `vault.json.bak`),
readable by your Mac account only. Back it up like any file: it's useless without your master
password. The window is a page served to this computer only (127.0.0.1, behind a secret address).

## Uninstall

```sh
locket uninstall
```

Your vault stays in `~/.locket` (still locked) unless you delete it.

## How it works

Plain Node.js (18 or newer), no dependencies: Node's own crypto for scrypt, AES-GCM and the 2-step
codes. The side panel and Touch ID use macOS's own scripting (JavaScript for Automation: nothing to
install, no administrator). `npm test` runs the tests.

MIT licence.
