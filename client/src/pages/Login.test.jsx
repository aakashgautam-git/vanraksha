import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client.js';
import { authApi } from '../api/index.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import Login from './Login.jsx';

vi.mock('../api/index.js', () => ({
  authApi: { login: vi.fn(), officerLogin: vi.fn(), me: vi.fn(), register: vi.fn() },
}));

function renderLogin(path = '/login') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<h1>Ranger dashboard</h1>} />
          <Route path="/my-reports" element={<h1>My reports page</h1>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Login page: citizens (email + password)', () => {
  beforeEach(() => vi.resetAllMocks());

  it('opens on the citizen tab and validates empty fields without calling the API', async () => {
    renderLogin();
    expect(screen.getByRole('heading', { name: 'Citizen sign-in' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email and password');
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it('shows the server error message when sign-in fails', async () => {
    authApi.login.mockRejectedValue(new ApiError('Incorrect email or password', { status: 401 }));
    renderLogin();
    await userEvent.type(screen.getByLabelText(/Email/), 'x@y.in');
    await userEvent.type(screen.getByLabelText(/Password/), 'wrong-pass1');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password');
    expect(localStorage.getItem('vanraksha.token')).toBeNull();
  });

  it('stores the token and sends citizens to their reports', async () => {
    authApi.login.mockResolvedValue({ token: 'jwt-c', user: { _id: '2', name: 'Priya', role: 'citizen' } });
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Citizen demo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'My reports page' })).toBeInTheDocument();
    expect(authApi.login).toHaveBeenCalledWith({ email: 'citizen@vanraksha.in', password: 'Citizen@123' });
    expect(localStorage.getItem('vanraksha.token')).toBe('jwt-c');
  });
});

describe('Login page: officers (PIN only)', () => {
  beforeEach(() => vi.resetAllMocks());

  it('shows only a PIN field on the officer tab', async () => {
    renderLogin('/login?as=officer');
    expect(screen.getByRole('heading', { name: 'Officer sign-in' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Officer PIN/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Email/)).toBeNull();
    expect(screen.queryByLabelText(/^Password/)).toBeNull();
  });

  it('asks for a PIN before calling the API', async () => {
    renderLogin('/login?as=officer');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your officer PIN');
    expect(authApi.officerLogin).not.toHaveBeenCalled();
  });

  it('signs in with the PIN and sends officers to the dashboard', async () => {
    authApi.officerLogin.mockResolvedValue({ token: 'jwt-o', user: { _id: '1', name: 'Meera', role: 'ranger' } });
    renderLogin('/login?as=officer');
    await userEvent.type(screen.getByLabelText(/Officer PIN/), '2468');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Ranger dashboard' })).toBeInTheDocument();
    expect(authApi.officerLogin).toHaveBeenCalledWith('2468');
    expect(authApi.login).not.toHaveBeenCalled();
    expect(localStorage.getItem('vanraksha.token')).toBe('jwt-o');
  });

  it('switches between the tabs', async () => {
    renderLogin();
    await userEvent.click(screen.getByRole('tab', { name: /Officer/ }));
    expect(screen.getByRole('heading', { name: 'Officer sign-in' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Citizen/ }));
    expect(screen.getByLabelText(/Email/)).toBeInTheDocument();
  });
});
