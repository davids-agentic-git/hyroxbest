# hyroxbest

Hyrox leaderboards by single discipline. The website is private for now and needs a password.

`docs/` is the page, served by GitHub Pages. The page and its data are encrypted (AES-GCM, with a key made from the password), so the files here can't be read without it. `tools/lock.mjs` encrypts them, `tools/lock.html` is the password page.

Flag pictures from [flag-icons](https://github.com/lipis/flag-icons) (MIT). The Barlow fonts are under the SIL Open Font License. Personal and academic project, not affiliated with HYROX.
