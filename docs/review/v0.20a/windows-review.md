# Run the isolated V0.19 review on Windows

Use this fallback if the Cloud preview gateway is unavailable. The launcher has been syntax-checked. Windows itself still requires a smoke test.

1. Install Docker Desktop and Ubuntu for WSL 2. In Docker Desktop, open Settings → Resources → WSL Integration → enable Ubuntu, then click Apply. Ubuntu needs Node.js 24 LTS and npm. Review runs best with this folder copied into Ubuntu's home directory.
2. Extract the ZIP. With Docker Desktop running, open the extracted folder in an Ubuntu terminal. Run `bash START-REVIEW.sh`. The first run downloads public dependencies and creates a new local synthetic database.
3. When the terminal shows **Open http://localhost:3000/login/email**, open that address in Edge or Chrome on the same PC. Enter the demo email and password printed by the launcher.
4. Keep Ubuntu open during review. To stop the web preview, press Ctrl+C. The named local database is retained while its containers remain running. This setup uses only localhost and does not require a Supabase account, paid provider or project credentials.

The ZIP contains the tested V0.19 source and clean setup scripts. It contains no data backup, generated credentials or hosted settings. Use browser device emulation on Windows for phone layout review.
