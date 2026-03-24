import { Link } from "wouter";
import { Heart } from "lucide-react";
import { APP_NAME } from "@/config/app-config";

const Logo = ({ small = false }: { small?: boolean }) => (
  <Heart className={`${small ? 'h-6 w-6' : 'h-8 w-8'} text-blue-600`} aria-hidden="true" />
);

export function Footer() {
  return (
    <footer className="py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid md:grid-cols-3 gap-8 text-sm text-slate-600">
        <div>
          <Link 
            href="/" 
            className="flex items-center gap-2 hover:opacity-80 transition-opacity cursor-pointer"
            onClick={() => {
              console.log("Logo clicked - navigating to home");
              window.location.href = "/";
            }}
          >
            <Logo small />
            <span className="font-semibold text-slate-900">{APP_NAME}</span>
          </Link>
          <p className="mt-3 max-w-xs">A modern platform for Medicaid work requirements: enrollee compliance, state oversight, and seamless integrations.</p>
        </div>
        <div>
          <h4 className="font-semibold text-slate-900">Platform</h4>
          <ul className="mt-3 space-y-2">
            <li><Link href="/#solution" className="hover:text-slate-900">Solution Overview</Link></li>
            <li><Link href="/#modules" className="hover:text-slate-900">Modules</Link></li>
            <li><Link href="/resources" className="hover:text-slate-900">Resources</Link></li>
            <li><Link href="/#why" className="hover:text-slate-900">Why {APP_NAME}</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-semibold text-slate-900">Company</h4>
          <ul className="mt-3 space-y-2">
            <li><Link href="/contact" className="hover:text-slate-900">Contact</Link></li>
            <li><Link href="/privacy-security" className="hover:text-slate-900">Privacy & Security</Link></li>
            <li><Link href="/terms-conditions" className="hover:text-slate-900">Terms & Conditions</Link></li>
            <li><Link href="/sms-terms" className="hover:text-slate-900">SMS & Messaging Terms</Link></li>
            <li><a href="#" className="hover:text-slate-900">Accessibility</a></li>
          </ul>
        </div>
      </div>
      <div className="mt-8 text-center text-xs text-slate-500">© {new Date().getFullYear()} {APP_NAME}. All rights reserved.</div>
    </footer>
  );
}