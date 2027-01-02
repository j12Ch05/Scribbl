import { BrowserRouter, Outlet, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { GuestOnly, RequireAuth } from './auth/guards'
import { Layout } from './components/Layout'
import { Landing } from './pages/Landing'
import { ForgotPassword, ResetCode, ResetPassword } from './pages/Password'
import { Profile } from './pages/Profile'
import { Settings } from './pages/Settings'
import { SignIn } from './pages/SignIn'
import { SignUp } from './pages/SignUp'
import { CheckEmail, ErrorPage, SignedOutElsewhere, Terms } from './pages/Simple'
import { VerifyEmail } from './pages/VerifyEmail'

const AppPage = () => (
  <main className="app-page">
    <Outlet />
  </main>
)

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Landing />} />
            <Route element={<GuestOnly />}>
              <Route path="/sign-up" element={<SignUp />} />
              <Route path="/sign-in" element={<SignIn />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-code" element={<ResetCode />} />
              <Route path="/reset-password" element={<ResetPassword />} />
            </Route>
            <Route element={<AppPage />}>
              <Route element={<RequireAuth />}>
                <Route path="/settings" element={<Settings />} />
                <Route path="/profile" element={<Profile />} />
              </Route>
            </Route>
            <Route path="/check-email" element={<CheckEmail />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/signed-out" element={<SignedOutElsewhere />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="*" element={<ErrorPage />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}