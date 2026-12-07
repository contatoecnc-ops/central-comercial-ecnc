"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Copia para a área de transferência; sem permissão, tenta o método antigo. */
async function escrever(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      // segue como falha
    }
    area.remove();
    return ok;
  }
}

export function CopyTextButton({
  text,
  label = "Copiar texto",
  onCopied,
}: {
  text: string;
  label?: string;
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!(await escrever(text))) {
      return void toast.error("O navegador não permitiu copiar. Selecione o texto e copie manualmente.");
    }
    toast.success("Copiado");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    onCopied?.();
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={copy}>
      {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copiado" : label}
    </Button>
  );
}
