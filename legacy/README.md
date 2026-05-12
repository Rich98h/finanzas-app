# Backend Python — legacy

Estos archivos formaban el backend Python que corría en Render.com y parseaba
emails de Gmail server-side antes de la migración a la arquitectura E2E
client-side.

**Estado:** ya no se despliegan. Se conservan como:

1. Referencia de los regex y reglas de parseo bancario (la lógica se portó a
   `frontend/src/parsers/`).
2. Backup en caso de que se necesite hacer una migración de datos one-off.
3. Documentación histórica de cómo funcionaba el sistema anterior.

## ¿Cómo correr los scripts viejos (solo para troubleshooting local)?

```bash
cd legacy
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
# Necesitás token.json y credentials.json de Gmail en el directorio raíz.
python sincronizar.py
```

⚠️ **No usar en producción.** El servidor leía y guardaba datos en plaintext
en Supabase — el nuevo flujo cifra todo en el cliente.

## Archivos

| Archivo | Rol antiguo |
|---|---|
| `main.py` | FastAPI + APScheduler (sync cada 6h, endpoints /health, /sync, /sync/status) |
| `sincronizar.py` | Orquestador equivalente a `frontend/src/sync/index.js` |
| `leer_emails.py` | Cliente Gmail server-side equivalente a `frontend/src/lib/gmail.js` |
| `gmail_connect.py` | OAuth Gmail (modo headless) |
| `parsers.py` | Parsers bancarios → migrados a `frontend/src/parsers/*.js` |
| `base_datos.py` | Cliente Supabase server-side |
| `categorizador.py` | Reglas de categorización → migradas a `frontend/src/lib/categorizador.js` |
| `Dockerfile`, `Procfile` | Despliegue Render |
| `probar_parsers.py`, `explorar_emails.py` | Scripts de debug |
