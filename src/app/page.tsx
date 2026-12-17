"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";
import { CheckCircle2, AlertCircle } from "lucide-react";
import AuthFrame from "@/components/ui/AuthFrame";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess(false);
    setLoading(true);

    try {
      // Sign in with Supabase
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (authError) {
        setError(authError.message || "Failed to sign in");
        setLoading(false);
        return;
      }

      if (!authData.user) {
        setError("No user data returned");
        setLoading(false);
        return;
      }

      // Fetch user profile to get role
      const { data: profileData, error: profileError } = await supabase
        .from("users_profile")
        .select("role")
        .eq("id", authData.user.id)
        .single();

      if (profileError) {
        setError("Failed to fetch user profile");
        setLoading(false);
        return;
      }

      const userRole = profileData?.role || "strategist";

      setSuccess(true);

      // Redirect based on role
      setTimeout(() => {
        if (userRole === "admin") {
          router.push("/dashboard");
        } else if (userRole === "founder") {
          router.push("/dashboard");
        } else if (userRole === "strategist") {
          router.push("/dashboard");
        } else {
          router.push("/upload");
        }
      }, 1000);
    } catch (err) {
      setError("An unexpected error occurred");
      setLoading(false);
    }
  };

  return (
    <AuthFrame eyebrow="Command center">
        {/* Error Message */}
        {error && (
          <div
            className="mb-6 p-4 rounded-xl flex items-start gap-3 border"
            style={{
              backgroundColor: "rgba(239,68,68,0.1)",
              borderColor: "rgba(239,68,68,0.3)",
            }}
          >
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: "#EF4444" }} />
            <p className="text-sm" style={{ color: "#EF4444" }}>
              {error}
            </p>
          </div>
        )}

        {/* Success Message */}
        {success && (
          <div
            className="mb-6 p-4 rounded-xl flex items-start gap-3 border"
            style={{
              backgroundColor: "rgba(34,197,94,0.1)",
              borderColor: "rgba(34,197,94,0.3)",
            }}
          >
            <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: "#22C55E" }} />
            <p className="text-sm" style={{ color: "#22C55E" }}>
              Login successful! Redirecting...
            </p>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Email Input */}
          <div>
            <label className="mb-2 block text-sm text-brand-text-secondary">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              disabled={loading}
              required
              className="input-base rounded-xl px-4 py-3"
            />
          </div>

          {/* Password Input */}
          <div>
            <label className="mb-2 block text-sm text-brand-text-secondary">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={loading}
              required
              className="input-base rounded-xl px-4 py-3"
            />
          </div>

          {/* Sign In Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-brand-gold py-3 font-semibold text-brand-bg transition-opacity disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        {/* Footer */}
        <p className="mt-8 text-center text-xs text-brand-text-secondary">
          Contact support for demo credentials
        </p>
    </AuthFrame>
  );
}
