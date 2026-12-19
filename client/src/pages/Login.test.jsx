import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client.js';
import { authApi } from '../api/index.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import Login from './Login.jsx';

vi.mock('../api/index.js', () => ({ authApi: { login: vi.fn(), me: vi.fn(), register: vi.fn() } }));

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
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

describe('Login page', () => {
  beforeEach(() => vi.resetAllMocks());

  it('validates empty fields without calling the API', async () => {
    renderLogin();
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

  it('stores the token and sends rangers to the dashboard', async () => {
    authApi.login.mockResolvedValue({ token: 'jwt-123', user: { _id: '1', name: 'Meera', role: 'ranger' } });
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Ranger demo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Ranger dashboard' })).toBeInTheDocument();
    expect(authApi.login).toHaveBeenCalledWith({ email: 'ranger@vanraksha.in', password: 'Ranger@123' });
    expect(localStorage.getItem('vanraksha.token')).toBe('jwt-123');
  });
});
