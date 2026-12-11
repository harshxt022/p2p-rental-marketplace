import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import AuthModal from './components/AuthModal';
import HomePage from './pages/HomePage';

// Route-level code splitting: the home page loads instantly, the rest on demand.
const PostAdPage = lazy(() => import('./pages/PostAdPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const ItemDetailPage = lazy(() => import('./pages/ItemDetailPage'));
const ChatsPage = lazy(() => import('./pages/ChatsPage'));
const MyAdsPage = lazy(() => import('./pages/MyAdsPage'));
const IncomingOrders = lazy(() => import('./pages/IncomingOrders'));
const MyRentals = lazy(() => import('./pages/MyRentals'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const BookingDetail = lazy(() => import('./pages/BookingDetail'));

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="w-10 h-10 rounded-full border-4 border-primary-fixed border-t-primary-container animate-spin" />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SocketProvider>
          <AuthModal />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/post-ad" element={<PostAdPage />} />
              <Route path="/account" element={<AccountPage />} />
              <Route path="/item/:id" element={<ItemDetailPage />} />
              <Route path="/chats" element={<ChatsPage />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/my-ads" element={<MyAdsPage />} />
              <Route path="/incoming-orders" element={<IncomingOrders />} />
              <Route path="/my-rentals" element={<MyRentals />} />
              <Route path="/my-orders" element={<Navigate to="/my-rentals" replace />} />
              <Route path="/booking/:id" element={<BookingDetail />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
