"use client";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
export function AdminSignIn() { return <Button onClick={() => void signIn("google", { callbackUrl: "/admin/data" })}>使用 Google 登录</Button>; }
