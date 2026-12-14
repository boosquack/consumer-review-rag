# Web app

A FastAPI server (`server.py`) and a React site over the code in `src/`.
The site source is in `frontend/`; its build output in `static/` is what the server serves.
Charts are from [EvilCharts](https://github.com/legions-developer/evilcharts) (MIT, licence in
`frontend/src/registry/`), copied in with one local change to legend ordering.
The Streamlit app in `app/` is separate and unchanged by this folder.

## Run locally

```sh
uv pip install -r web/requirements.txt
uv run uvicorn web.server:app --reload
```

Open http://localhost:8000. `GROQ_API_KEY` is read from `.env`.

## Change the front end

With the server running:

```sh
cd web/frontend
npm install
npm run dev      # live reload, proxies /api to :8000
npm run build    # rebuild web/static before committing
```

## GitHub Pages

The built site in `docs/` is served by GitHub Pages (repository Settings > Pages > Deploy from a
branch > `main`, `/docs`). Pages serves files only, so that build shows the charts and the saved
answers to the example questions from `frontend/src/snapshot.json`, and links to the Streamlit
app for new questions.

After a front-end, data or evaluation change, rebuild it and commit the result:

```sh
uv run python -m web.export_snapshot
cd web/frontend && npm run build:pages
```

## Test

```sh
uv run --with httpx python -m unittest tests.test_web -v
```

## Deploy

The root `Dockerfile` builds an image with the model and index already inside.
Give the host about 2 GB of memory and set `GROQ_API_KEY` as a secret.
The image has not been built or deployed yet.
