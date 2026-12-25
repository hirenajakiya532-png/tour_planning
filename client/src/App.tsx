import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { HomePage } from './pages/HomePage';
import {
  LoginPage,
  RegisterPage,
  VerifyEmailPage,
  ForgotPasswordPage,
  ResetPasswordPage,
} from './pages/AuthPages';
import { DestinationsPage } from './pages/DestinationsPage';
import { PlannerPage } from './pages/PlannerPage';
import { HotelsPage } from './pages/HotelsPage';
import { HotelPortalPage } from './pages/HotelPortalPage';
import { RestaurantsPage } from './pages/RestaurantsPage';
import { ToursPage } from './pages/ToursPage';
import { TourPortalPage } from './pages/TourPortalPage';
import { PassesPage } from './pages/PassesPage';
import { PassVerifyPage } from './pages/PassVerifyPage';
import { CheckinPage } from './pages/CheckinPage';
import { WalletPage } from './pages/WalletPage';
import { DashboardPage } from './pages/DashboardPage';
import { AdminPage } from './pages/AdminPage';

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-navy-950 dark:text-slate-100">
        <Navbar />
        <main className="flex-1">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/destinations" element={<DestinationsPage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/hotels" element={<HotelsPage />} />
            <Route path="/hotel-portal" element={<HotelPortalPage />} />
            <Route path="/restaurants" element={<RestaurantsPage />} />
            <Route path="/tours" element={<ToursPage />} />
            <Route path="/tour-portal" element={<TourPortalPage />} />
            <Route path="/passes" element={<PassesPage />} />
            <Route path="/pass-verify" element={<PassVerifyPage />} />
            <Route path="/checkin" element={<CheckinPage />} />
            <Route path="/wallet" element={<WalletPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route
              path="*"
              element={
                <div className="mx-auto max-w-xl px-4 py-24 text-center">
                  <h1 className="font-display text-4xl font-extrabold text-navy-900 dark:text-white">404</h1>
                  <p className="mt-2 text-slate-500">Page not found.</p>
                </div>
              }
            />
          </Routes>
        </main>
        <Footer />
      </div>
    </BrowserRouter>
  );
}
