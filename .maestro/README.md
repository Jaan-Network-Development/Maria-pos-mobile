# End-to-end tests (Maestro)

These flows drive the real app on an emulator or phone.

1. Install Maestro: `curl -fsSL "https://get.maestro.mobile.dev" | bash`
2. Install the app on a running emulator or a USB-connected phone. Use a dev build (`npx expo run:android`) or an EAS build.
3. Run all flows in order: `maestro test .maestro/`

`01` resets the app, sets the PIN to `1234`, loads the sample data and makes a cash sale. `02` logs out and checks the PIN login. Screenshots are saved in the folder you run from.

These flows erase the app's data (`clearState`). Never run them against a device that holds real shop data.
