import { Link } from "wouter";
import { Heart } from "lucide-react";
import { APP_NAME } from "@/config/app-config";

const Logo = () => (
  <Heart className="h-8 w-8 text-blue-600" aria-hidden="true" />
);

export function Header() {
  return (
    <header className="sticky top-0 z-40 bg-white/80 backdrop-blur border-b">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity cursor-pointer">
          <Logo />
          <span className="font-semibold tracking-tight">{APP_NAME}</span>
        </Link>

        <div className="flex items-center gap-2">
          <a
            href="/login"
            className="inline-block rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-blue-700"
            data-testid="nav-login-button"
          >
            Login
          </a>
        </div>
      </div>
    </header>
  );
}
