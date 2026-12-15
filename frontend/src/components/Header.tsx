import { useLocation } from '@tanstack/react-router';
import type { UserRole } from '@zglosto/contracts';
import { LayoutDashboard, LogIn, LogOut, Menu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from './ui/button';
import { CityEmblem } from './CityEmblem';
import { LanguageSwitcher } from './LanguageSwitcher';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { getCityIdentity } from '../config/white-label';
import { getCurrentLocale } from '../i18n';

interface HeaderProps {
  onLoginClick: () => void;
  onHomeClick: () => void;
  onDashboardClick: () => void;
  onLogoutClick: () => void;
  isLoggedIn: boolean;
  userRole: UserRole;
}

export function Header({
  onLoginClick,
  onHomeClick,
  onDashboardClick,
  onLogoutClick,
  isLoggedIn,
  userRole,
}: HeaderProps) {
  const { t } = useTranslation();
  const cityName = getCityIdentity(getCurrentLocale()).displayName;
  // The login page already is the login action, so the header does not repeat it.
  const isOnLoginPage = useLocation({ select: (location) => location.pathname === '/login' });

  const getDashboardButtonText = () => {
    if (!isLoggedIn) {
      return t(($) => $.navigation.login);
    }

    switch (userRole) {
      case 'admin':
        return t(($) => $.navigation.adminDashboard);
      case 'sluzby':
        return t(($) => $.navigation.serviceDashboard);
      case 'mieszkaniec':
        return t(($) => $.navigation.residentDashboard);
      default:
        return t(($) => $.navigation.userDashboard);
    }
  };
  const dashboardButtonText = getDashboardButtonText();

  return (
    <header className="border-b border-border bg-card">
      <div className="container mx-auto px-4 py-3 sm:py-4">
        <div className="flex items-center justify-between gap-3 sm:hidden">
          <button
            type="button"
            onClick={onHomeClick}
            className="flex min-w-0 items-center gap-2 rounded-lg outline-none transition-opacity hover:opacity-80 focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={t(($) => $.navigation.home)}
          >
            <CityEmblem className="size-9 shrink-0" />
            <span className="truncate font-display text-base font-extrabold tracking-tight text-foreground [font-stretch:112%]">
              {cityName}
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <LanguageSwitcher variant="compact" />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-lg"
                    className="size-10"
                    aria-label={t(($) => $.navigation.openMenu)}
                  />
                }
              >
                <Menu aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-max min-w-48">
                {isLoggedIn ? (
                  <>
                    <DropdownMenuItem onClick={onDashboardClick} className="min-h-10 px-3">
                      <LayoutDashboard aria-hidden="true" />
                      {dashboardButtonText}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={onLogoutClick}
                      className="min-h-10 px-3"
                    >
                      <LogOut aria-hidden="true" />
                      {t(($) => $.navigation.logout)}
                    </DropdownMenuItem>
                  </>
                ) : isOnLoginPage ? (
                  <DropdownMenuItem onClick={onHomeClick} className="min-h-10 px-3">
                    {t(($) => $.navigation.home)}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={onLoginClick} className="min-h-10 px-3">
                    <LogIn aria-hidden="true" />
                    {t(($) => $.navigation.login)}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="hidden items-center justify-between gap-6 sm:flex">
          <button
            type="button"
            onClick={onHomeClick}
            className="flex min-w-0 items-center gap-3 rounded-lg outline-none transition-opacity hover:opacity-80 focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={t(($) => $.navigation.home)}
          >
            <CityEmblem className="size-10 shrink-0 lg:size-11" />
            <span className="truncate font-display text-lg font-extrabold tracking-tight text-foreground [font-stretch:112%]">
              {cityName}
            </span>
          </button>

          <div className="flex shrink-0 items-center justify-end gap-2 lg:gap-3">
            <LanguageSwitcher variant="full" />
            {isLoggedIn ? (
              <>
                <Button variant="outline" size="lg" onClick={onDashboardClick}>
                  <LayoutDashboard aria-hidden="true" />
                  {dashboardButtonText}
                </Button>
                <Button variant="ghost" size="lg" onClick={onLogoutClick}>
                  <LogOut aria-hidden="true" />
                  {t(($) => $.navigation.logout)}
                </Button>
              </>
            ) : isOnLoginPage ? null : (
              <Button variant="outline" size="lg" onClick={onLoginClick}>
                <LogIn aria-hidden="true" />
                {t(($) => $.navigation.login)}
              </Button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
