import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import DashboardSkeleton from "./DashboardSkeleton";

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) return <DashboardSkeleton />;

  if (!isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return children;
}
