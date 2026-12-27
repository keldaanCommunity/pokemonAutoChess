# Pokemon Auto Chess

Open-source, non-profit game. For fans, by fans.

## All rights to The Pokemon Company. Pokemon Auto Chess can stop at any time, whenever The Pokemon Company wants.

![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)

Play: [https://pokemon-auto-chess.com](https://pokemon-auto-chess.com/)

Source: [https://github.com/keldaanCommunity/pokemonAutoChess](https://github.com/keldaanCommunity/pokemonAutoChess)

## Getting started

### Docker (recommended for onboarding)

Install and start [Docker Desktop](https://www.docker.com/products/docker-desktop/),
then clone or download this repository. On Windows, double-click `start-local.bat`.
On any platform, run:

```
docker compose up --build --watch
```

Once the application is ready, open [http://localhost:9000](http://localhost:9000/)
and create a local account with an email and password. Docker supplies Node.js,
MongoDB and a Firebase Auth emulator; no Firebase account, credentials or local
Node.js installation is needed. The first build downloads dependencies and music
and packs the game assets, so it may take a while.

The local database is initially populated with the bundled bots. MongoDB data and
emulated accounts persist between normal stops and restarts. Stop the services
with Ctrl+C; do not use real credentials in the local emulator. The emulator and
game ports are exposed only on the local machine. This setup is for development,
not deployment.

Docker runs `npm run dev` inside the application container. Source changes under
`app/` are synchronized automatically, except assets and files under
`app/public/dist/`. Refresh the browser after client changes; rebuild the image
to apply asset changes. See the
[Docker guide](docker/README.md) for details and troubleshooting.

### Manual setup

Install [Node LTS](https://nodejs.org/en). (It's recommended to use [nvm](https://github.com/nvm-sh/nvm) to install Node with the proper version)

Install project dependencies:
```
npm install
```

Download the music files and pack all the game assets:
```
npm run download-music
npm run assetpack
```

Game files are ready, now you need to configure two things: the database (MongoDB), and the authentication provider (Firebase).

Pokemon Auto Chess use mongoDB to store its data and Firebase for authentication. Those 2 dependencies requires credentials to use. Credentials will be stored in a `.env` file in the root folder of the repository. If you do not have a `.env` file in your root repository, make one now and open it in notepad.

### MongoDB

You can either setup the mongo database using the cloud based [MongoDB Atlas](https://www.mongodb.com/atlas/database) or using the [local installation](https://www.mongodb.com/try/download/community).

In both cases, create a database named `dev` with an empty collection named `botv2`. Then retrieve the URI connection. 

If you are using MongoDB Cloud, you may need to create an admin user under Database Access > Create a New User. Make sure to Add Built-in Role > Atlas admin.

- A cloud uri will look like smth `mongodb+srv://admin:<password>@<cluster>.mongodb.net/dev?retryWrites=true&w=majority`.
- The local uri will look smth like `mongodb://localhost:27017/dev`.

In order to play against bots, you will need to load bots data into your newly created database. In MongoDB Compass, import bots data (`./db-commmands/botv2.json`) in the `botv2` empty collection.

In the `.env` file at the root folder, add the mongoDB URI:

```
MONGO_URI=mongodb://localhost:27017/dev
```

### Firebase

Pokemon Auto Chess uses the Firebase authentication module to let players create accounts and login to the game.

First create an account and a firebase project at [https://console.firebase.google.com/](https://console.firebase.google.com/).

Inside the firebase project, create a web app called for example `pokemon-auto-chess-test`.

Add your newly created firebase config in `.env`. All those credentials should be available in the "Configure SDK" section.

```
FIREBASE_API_KEY=<firebase_api_key>
FIREBASE_AUTH_DOMAIN=<firebase_auth_domain>
FIREBASE_PROJECT_ID=<firebase_project_id>
FIREBASE_STORAGE_BUCKET=<firebase_storage_bucket>
FIREBASE_MESSAGING_SENDER_ID=<firebase_messaging_sender_id>
FIREBASE_APP_ID=<firebase_app_id>
```

Then setup the authentication module. In sign in methods, only choose mail/password and anonymous. 

You need to generate a SDK Admin Firebase private key for the server to be able to connect as administrator of the firebase project.

This option is available in Project settings > Service accounts

The private key is a json that contain those informations:

```json
{
  "type": "<type>",
  "project_id": "<project_id>",
  "private_key_id": "<private_key_id>",
  "private_key": "<private_key>",
  "client_email": "<client_email>",
  "client_id": "<client_id>",
  "auth_uri": "<auth_uri>",
  "token_uri": "<token_uri>",
  "auth_provider_x509_cert_url": "<auth_provider_x509_cert_url>",
  "client_x509_cert_url": "<client_x509_cert_url>",
  "universe_domain": "<universe_domain>"
}
```

Add those informations to the `.env`

```
FIREBASE_CLIENT_EMAIL=<client_email>
FIREBASE_PRIVATE_KEY=<private_key>
```

And you are done for the configuration part. Now you should be able to run the game locally ! 

### Run the game

Make sure you did all the previous steps correctly.

To start the development server on your machine:

```
npm run dev
```

Game should run locally on port [http://localhost:9000/](http://localhost:9000/)

Development server is useful to quickly test your configuration and work on modifications to the game code. But it's not fully optimized for production.

To make the project production ready, first build the project with:

```
npm run build
```

This task is typically done in Continuous Integration tools.

Then deploy the built files and run the project on your production machine with this command:
```
npm run start
```

### Administration rights

You might want to have full access rights on your local version. To do so, you can set your role to `ADMIN` by editing your player rights in the `usermetadatas` table.

# Development

- Assets are automatically packed from `public/src/assets` to `public/dist/client/assets` with assetpack: `npm run assetpack` ; You will need to run assetpack everytime you change the assets
- The source `app/public/src/assets/atlas.json` is formatted and checked by Biome; Assetpack writes a minified copy to the client assets in `dist`.
- AssetPack 1.7 emits packed atlases next to the output path of their `{tps}` directory. Run `npm test --prefix edit/assetpack` to check the Phaser atlas and index pipeline.
- The game use precomputed data stored in `app/models/precomputed` folder ; You will need to run `npm run precompute` everytime you change pokemon or synergy data
- We recommend VSCode and the extension Biome for formatting and linting
- Run the tests with `npm test`. See [TESTING.md](TESTING.md) for where to put a test and how to write one

## Scenario Builder (dev mode only)

Build two teams with any Pokémon and items, then watch them fight, without playing a game up to that point. Useful to reproduce bugs and check balance changes.

It needs `MODE=dev`: the Docker setup already sets it, otherwise add `MODE=dev` to your `.env` and restart `npm run dev`. In production builds the page is hidden and the server ignores scenarios.

1. Join the lobby and click **Scenario Builder** in the sidebar (or open [http://localhost:9000/scenario](http://localhost:9000/scenario)).
2. Pick a Pokémon, then click a cell to place it. Drag items onto a Pokémon. Right-click removes.
3. Switch between **Your team** and **Opponent**, and optionally pick a region for each (Test Dungeon by default).
4. Click **Simulate fight**.

Teams and regions are saved in your browser, and **Save** / **Load** export a single board as JSON. If you stay in the game, the same boards fight again each round.

Things to keep in mind:
- Fights keep the normal randomness (crits, targeting, weather).
- As in a real match, either side can be the home side, so the fight is drawn on one of the two regions.

## How to deploy your own Pokemon Auto Chess

See this [README](https://github.com/keldaanCommunity/pokemonAutoChess/blob/master/deployment/README.md)
