import React, { createContext, useContext, useState } from "react";
import { Auth0Provider as RealAuth0Provider, useAuth0 } from "@auth0/auth0-react";

/**
 * Auth0 Configuration & Custom Provider
 * 
 * Reads VITE_AUTH0_DOMAIN and VITE_AUTH0_CLIENT_ID from environment.
 * If credentials are not yet configured in .env, provides a graceful local simulation
 * so development/testing is not blocked, while immediately adopting real Auth0 once credentials are added.
 */

const domain = import.meta.env.VITE_AUTH0_DOMAIN;
const clientId = import.meta.env.VITE_AUTH0_CLIENT_ID;

const isAuth0Configured = 
  Boolean(domain && clientId && !domain.includes("sample") && !clientId.includes("placeholder"));

const CustomAuthContext = createContext(null);

// Wrapper for when real Auth0 is active
function RealAuthBridge({ children }) {
  const auth0 = useAuth0();
  
  return (
    <CustomAuthContext.Provider value={{
      isAuthenticated: auth0.isAuthenticated,
      isLoading: auth0.isLoading,
      user: auth0.user, // Real Auth0 user object directly from SDK
      loginWithRedirect: auth0.loginWithRedirect,
      logout: (options) => auth0.logout({ logoutParams: { returnTo: window.location.origin }, ...options }),
      error: auth0.error,
      isRealAuth0: true
    }}>
      {children}
    </CustomAuthContext.Provider>
  );
}

// Only a synthetic identifier survives a refresh in local test mode.
function mockIdentity(id) {
  return { name: "Verified Patient", email: id + "@example.invalid", picture: null, sub: "auth0|local_" + id };
}

function MockAuthFallbackProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const id = sessionStorage.getItem("nuri_mock_id");
      return /^[0-9a-f]{32}$/.test(id) ? mockIdentity(id) : null;
    } catch { return null; }
  });

  const loginWithRedirect = () => {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
    try { sessionStorage.setItem("nuri_mock_id", id); } catch { /* Memory only. */ }
    setUser(mockIdentity(id));
    window.location.hash = "#/patient/dashboard";
  };

  const logout = () => {
    try { sessionStorage.removeItem("nuri_mock_id"); } catch { /* Memory only. */ }
    setUser(null);
    window.location.hash = "#/";
  };

  return (
    <CustomAuthContext.Provider value={{
      isAuthenticated: !!user,
      isLoading: false,
      user,
      loginWithRedirect,
      logout,
      error: null,
      isRealAuth0: false
    }}>
      {children}
    </CustomAuthContext.Provider>
  );
}

export function AuthProvider({ children }) {
  if (isAuth0Configured) {
    return (
      <RealAuth0Provider
        domain={domain}
        clientId={clientId}
        authorizationParams={{
          redirect_uri: window.location.origin
        }}
      >
        <RealAuthBridge>
          {children}
        </RealAuthBridge>
      </RealAuth0Provider>
    );
  }

  return (
    <MockAuthFallbackProvider>
      {children}
    </MockAuthFallbackProvider>
  );
}

export function useAuth() {
  const context = useContext(CustomAuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
