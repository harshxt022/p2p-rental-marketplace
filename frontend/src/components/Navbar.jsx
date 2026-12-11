import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Search,
  MapPin,
  PlusCircle,
  MessageSquare,
  Package,
  User,
  LogOut,
  BadgeCheck,
  Sparkles,
  ChevronDown,
  ClipboardList,
  LayoutDashboard,
  ShoppingBag
} from 'lucide-react';
import { CITIES } from '../constants';
import { useAuth } from '../context/AuthContext';
import useChatUnread from '../hooks/useChatUnread';
import useDismiss from '../hooks/useDismiss';
import NotificationBell from './NotificationBell';

const navLinkClass = ({ isActive }) =>
  `hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-label-md transition-colors ${
    isActive
      ? 'text-on-surface bg-surface-container-low'
      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low'
  }`;

const MENU_LINKS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/my-ads', label: 'My Ads', icon: Package },
  { to: '/incoming-orders', label: 'Incoming Orders', icon: ClipboardList },
  { to: '/my-rentals', label: 'My Rentals', icon: ShoppingBag },
  { to: '/account', label: 'Account', icon: User }
];

export default function Navbar({ selectedCity = 'All Cities', onCityChange, searchQuery = '', onSearchSubmit }) {
  const { user, logout, openAuthModal } = useAuth();
  const chatUnread = useChatUnread();
  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useDismiss(menuOpen, closeMenu, menuRef);

  const handleSearch = (e) => {
    e.preventDefault();
    if (onSearchSubmit) {
      onSearchSubmit(localSearch);
    } else {
      const params = new URLSearchParams();
      if (localSearch.trim()) params.set('q', localSearch.trim());
      if (selectedCity && selectedCity !== 'All Cities') params.set('city', selectedCity);
      navigate(`/${params.toString() ? `?${params.toString()}` : ''}`);
    }
  };

  const handleCitySelect = (city) => {
    if (onCityChange) {
      onCityChange(city);
    } else {
      const params = new URLSearchParams();
      if (city !== 'All Cities') params.set('city', city);
      navigate(`/${params.toString() ? `?${params.toString()}` : ''}`);
    }
  };

  const chatBadge =
    chatUnread > 0 ? (
      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-primary-container text-on-primary text-[10px] font-bold flex items-center justify-center">
        {chatUnread > 9 ? '9+' : chatUnread}
      </span>
    ) : null;

  return (
    <header className="fixed top-0 left-0 right-0 z-40 bg-surface-container-lowest/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] border-b border-surface-container">
      <div className="h-20 max-w-7xl mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop flex items-center justify-between gap-3">
        <div className="flex items-center gap-4 shrink-0">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-primary-container text-on-primary flex items-center justify-center shadow-[0_4px_14px_rgba(249,115,22,0.35)]">
              <Sparkles className="w-5 h-5" />
            </div>
            <span className="hidden min-[400px]:inline text-headline-md font-extrabold tracking-tight text-on-surface">
              Rent<span className="text-primary-container">Mate</span>
            </span>
          </Link>

          <div className="relative hidden md:flex items-center bg-surface-container-low rounded-full px-3 py-1.5 border border-surface-container">
            <MapPin className="w-4 h-4 text-primary-container mr-1.5 shrink-0" />
            <select
              aria-label="Select city"
              value={selectedCity}
              onChange={(e) => handleCitySelect(e.target.value)}
              className="bg-transparent text-label-md text-on-surface appearance-none pr-6 focus:outline-none cursor-pointer"
            >
              <option value="All Cities">All Cities</option>
              {CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant absolute right-2.5 pointer-events-none" />
          </div>
        </div>

        <form
          onSubmit={handleSearch}
          role="search"
          className="hidden lg:flex flex-1 max-w-md items-center bg-surface-container-low rounded-full px-4 py-2 border border-surface-container focus-within:border-primary-container transition-colors"
        >
          <Search className="w-4 h-4 text-on-surface-variant mr-2 shrink-0" />
          <input
            type="search"
            aria-label="Search rentals"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Search PS5, DSLR, tent..."
            className="w-full bg-transparent text-body-md text-on-surface placeholder:text-outline focus:outline-none"
          />
        </form>

        <nav className="flex items-center gap-1.5 sm:gap-3">
          <Link
            to="/post-ad"
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full bg-primary-container text-on-primary text-label-md shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95 transition-all"
          >
            <PlusCircle className="w-4 h-4" />
            <span className="hidden min-[480px]:inline">Rent Out</span>
          </Link>

          <NavLink to="/chats" className={navLinkClass}>
            <MessageSquare className="w-4 h-4" />
            <span>Chats</span>
            {chatBadge}
          </NavLink>

          <NavLink to="/my-ads" className={navLinkClass}>
            <Package className="w-4 h-4" />
            <span>My Ads</span>
          </NavLink>

          <NotificationBell />

          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className="relative flex items-center gap-2 px-2.5 py-1.5 rounded-full bg-surface-container-low hover:bg-surface-container transition-colors"
              >
                <div className="w-7 h-7 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center text-label-sm font-bold">
                  {user.name?.charAt(0).toUpperCase()}
                </div>
                <span className="hidden xl:inline text-label-md text-on-surface max-w-[100px] truncate">
                  {user.name?.split(' ')[0]}
                </span>
                {user.isVerified && <BadgeCheck className="w-4 h-4 text-secondary" />}
                <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant" />
                {chatUnread > 0 && (
                  <span className="sm:hidden absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-primary-container" />
                )}
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 bg-surface-container-lowest rounded-xl shadow-[0_12px_24px_-4px_rgba(41,37,36,0.12)] border border-surface-container py-2 z-50"
                >
                  <div className="px-4 py-2 border-b border-surface-container">
                    <p className="text-label-md text-on-surface truncate">{user.name}</p>
                    <p className="text-body-sm text-on-surface-variant truncate">{user.email}</p>
                  </div>
                  {MENU_LINKS.map(({ to, label, icon: Icon }) => (
                    <Link
                      key={to}
                      to={to}
                      onClick={closeMenu}
                      className="flex items-center gap-2 px-4 py-2 text-body-md text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                    >
                      <Icon className="w-4 h-4" />
                      <span>{label}</span>
                    </Link>
                  ))}
                  <Link
                    to="/chats"
                    onClick={closeMenu}
                    className="flex items-center gap-2 px-4 py-2 text-body-md text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface sm:hidden"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span className="flex-1">Chats</span>
                    {chatBadge}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      closeMenu();
                      logout();
                      navigate('/');
                    }}
                    className="w-full flex items-center gap-2 px-4 py-2 text-body-md text-error hover:bg-surface-container-low text-left"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="px-4 py-2 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface hover:bg-surface-container-low transition-colors"
            >
              Login
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
