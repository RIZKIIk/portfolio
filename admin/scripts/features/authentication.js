const setStatus = (element, message, isError = false) => {
    if (!element) return;
    element.textContent = message;
    element.dataset.error = String(isError);
};

/** Owns admin login, session state, recovery, password changes, and logout. */
export function initializeAdminAuthentication({
    client,
    adminEmail,
    config,
    onAuthenticated,
    onSignedOut
}) {
    const authView = document.querySelector('#auth-view');
    const dashboardView = document.querySelector('#dashboard-view');
    const loginForm = document.querySelector('#login-form');
    const authStatus = document.querySelector('#auth-status');
    const forgotPasswordButton = document.querySelector('#forgot-password-button');
    const forgotPasswordForm = document.querySelector('#forgot-password-form');
    const backToLogin = document.querySelector('#back-to-login');
    const recoveryUpdateForm = document.querySelector('#recovery-update-form');
    const recoveryStatus = document.querySelector('#recovery-status');
    const recoveryUpdateStatus = document.querySelector('#recovery-update-status');
    const passwordPanel = document.querySelector('#password-panel');
    const passwordForm = document.querySelector('#password-form');
    const passwordStatus = document.querySelector('#password-status');
    const formStatus = document.querySelector('#form-status');
    let dashboardActive = false;

    const showDashboard = () => {
        if (dashboardActive) return;
        dashboardActive = true;
        authView.hidden = true;
        dashboardView.hidden = false;
        onAuthenticated?.();
    };

    const showLogin = () => {
        loginForm.hidden = false;
        forgotPasswordForm.hidden = true;
        recoveryUpdateForm.hidden = true;
        setStatus(authStatus, '');
        setStatus(recoveryStatus, '');
        setStatus(recoveryUpdateStatus, '');
    };

    const handleSignedOut = () => {
        if (!dashboardActive) return;
        dashboardActive = false;
        dashboardView.hidden = true;
        authView.hidden = false;
        loginForm.reset();
        showLogin();
        onSignedOut?.();
    };

    const showRecoveryUpdate = () => {
        const leavingDashboard = dashboardActive;
        dashboardActive = false;
        authView.hidden = false;
        dashboardView.hidden = true;
        loginForm.hidden = true;
        forgotPasswordForm.hidden = true;
        recoveryUpdateForm.hidden = false;
        document.querySelector('#recovery-password').focus();
        if (leavingDashboard) onSignedOut?.();
    };

    document.querySelectorAll('.password-toggle').forEach((toggle) => {
        toggle.addEventListener('click', () => {
            const input = document.getElementById(toggle.dataset.passwordTarget);
            if (!input) return;
            const visible = input.type === 'text';
            input.type = visible ? 'password' : 'text';
            toggle.setAttribute('aria-label', visible ? 'Tampilkan password' : 'Sembunyikan password');
            toggle.querySelector('span').textContent = visible ? '◉' : '◌';
        });
    });

    client.auth.getSession().then(async ({ data, error }) => {
        if (error) {
            authView.hidden = false;
            setStatus(authStatus, 'Sesi belum dapat diperiksa. Muat ulang halaman lalu coba lagi.', true);
            return;
        }

        const sessionEmail = data.session?.user?.email?.trim().toLowerCase();
        if (data.session && sessionEmail === adminEmail) {
            showDashboard();
        } else {
            authView.hidden = false;
            if (data.session) {
                try {
                    const { error: signOutError } = await client.auth.signOut();
                    if (signOutError) {
                        setStatus(authStatus, 'Sesi akun ini belum dapat ditutup. Muat ulang halaman lalu coba lagi.', true);
                    }
                } catch {
                    setStatus(authStatus, 'Sesi akun ini belum dapat ditutup. Muat ulang halaman lalu coba lagi.', true);
                }
            }
        }
    }).catch(() => {
        authView.hidden = false;
        setStatus(authStatus, 'Koneksi autentikasi belum tersedia. Periksa koneksi lalu coba lagi.', true);
    });

    const { data: authListener } = client.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') showRecoveryUpdate();
        if (event === 'SIGNED_OUT') handleSignedOut();
    });

    loginForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const email = document.querySelector('#login-email').value.trim().toLowerCase();
        if (email !== adminEmail) {
            setStatus(authStatus, 'Email ini bukan email admin yang terdaftar.', true);
            return;
        }

        const submitButton = loginForm.querySelector('[type="submit"]');
        submitButton.disabled = true;
        submitButton.textContent = 'Memeriksa…';
        try {
            const { data, error } = await client.auth.signInWithPassword({
                email,
                password: document.querySelector('#login-password').value
            });
            if (error) setStatus(authStatus, error.message, true);
            else if (data.user?.email?.trim().toLowerCase() === adminEmail) showDashboard();
            else {
                await client.auth.signOut();
                setStatus(authStatus, 'Akun ini tidak memiliki akses admin.', true);
            }
        } catch {
            setStatus(authStatus, 'Login belum berhasil. Periksa koneksi lalu coba lagi.', true);
        } finally {
            submitButton.disabled = false;
            submitButton.textContent = 'Masuk';
        }
    });

    forgotPasswordButton.addEventListener('click', () => {
        loginForm.hidden = true;
        forgotPasswordForm.hidden = false;
        document.querySelector('#recovery-email').value = document.querySelector('#login-email').value;
        document.querySelector('#recovery-email').focus();
    });

    backToLogin.addEventListener('click', showLogin);

    forgotPasswordForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const email = document.querySelector('#recovery-email').value.trim().toLowerCase();
        if (email !== adminEmail) {
            setStatus(recoveryStatus, 'Email ini bukan email admin yang terdaftar.', true);
            return;
        }

        const localRedirect = window.location.protocol === 'file:'
            ? ''
            : `${window.location.origin}${window.location.pathname}`;
        const redirectTo = config.authRedirectUrl || localRedirect;
        if (!redirectTo) {
            setStatus(recoveryStatus, 'URL recovery belum dikonfigurasi.', true);
            return;
        }

        const submitButton = forgotPasswordForm.querySelector('[type="submit"]');
        submitButton.disabled = true;
        try {
            const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
            if (error) setStatus(recoveryStatus, error.message, true);
            else setStatus(recoveryStatus, 'Link reset sudah dikirim. Cek inbox atau folder spam email Anda.');
        } catch {
            setStatus(recoveryStatus, 'Link reset belum dapat dikirim. Periksa koneksi lalu coba lagi.', true);
        } finally {
            submitButton.disabled = false;
        }
    });

    recoveryUpdateForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const password = document.querySelector('#recovery-password').value;
        const confirmation = document.querySelector('#recovery-confirm-password').value;
        if (password !== confirmation) {
            setStatus(recoveryUpdateStatus, 'Konfirmasi password tidak sama.', true);
            return;
        }

        const submitButton = recoveryUpdateForm.querySelector('[type="submit"]');
        submitButton.disabled = true;
        try {
            const { error } = await client.auth.updateUser({ password });
            if (error) {
                setStatus(recoveryUpdateStatus, error.message, true);
                return;
            }
            const { error: signOutError } = await client.auth.signOut();
            if (signOutError) {
                setStatus(recoveryUpdateStatus, 'Password berhasil diubah. Muat ulang halaman lalu masuk kembali.');
                return;
            }
            setStatus(recoveryUpdateStatus, 'Password berhasil diubah. Silakan masuk kembali.');
            window.setTimeout(showLogin, 1800);
        } catch {
            setStatus(recoveryUpdateStatus, 'Password belum dapat diperbarui. Periksa koneksi lalu coba lagi.', true);
        } finally {
            submitButton.disabled = false;
        }
    });

    document.querySelector('#logout-button').addEventListener('click', async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            const { error } = await client.auth.signOut();
            if (error) {
                setStatus(formStatus, 'Keluar belum berhasil. Coba lagi.', true);
                return;
            }
            handleSignedOut();
        } catch {
            setStatus(formStatus, 'Koneksi terputus. Keluar belum berhasil.', true);
        } finally {
            button.disabled = false;
        }
    });

    document.querySelector('#change-password-button').addEventListener('click', () => {
        passwordPanel.hidden = false;
        document.querySelector('#new-password').focus();
    });
    document.querySelector('#cancel-password').addEventListener('click', () => {
        passwordPanel.hidden = true;
        passwordForm.reset();
        setStatus(passwordStatus, '');
    });
    passwordForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const password = document.querySelector('#new-password').value;
        const confirmation = document.querySelector('#confirm-password').value;
        if (password !== confirmation) {
            setStatus(passwordStatus, 'Konfirmasi password tidak sama.', true);
            return;
        }

        const submitButton = passwordForm.querySelector('[type="submit"]');
        submitButton.disabled = true;
        try {
            const { error } = await client.auth.updateUser({ password });
            if (error) {
                setStatus(passwordStatus, error.message, true);
                return;
            }
            passwordForm.reset();
            setStatus(passwordStatus, 'Password berhasil diubah.');
        } catch {
            setStatus(passwordStatus, 'Password belum dapat diperbarui. Periksa koneksi lalu coba lagi.', true);
        } finally {
            submitButton.disabled = false;
        }
    });

    window.addEventListener('pagehide', () => authListener?.subscription?.unsubscribe(), { once: true });
}
