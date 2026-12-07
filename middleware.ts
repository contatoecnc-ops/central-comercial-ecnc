import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Telas de leitura do analista (reaproveitam as páginas do admin). Fora desta lista: acesso negado.
// Rotas de escrita ficam de fora de propósito: nova, novo, editar e a fila de aprovações.
const ANALISTA_READ = /^\/admin\/(tarefas|vendas|catalogo|manuais|conteudo|analise)(\/|$)/;
const ANALISTA_WRITE =
  /^\/admin\/(tarefas\/nova|catalogo\/nova|catalogo\/[^/]+\/editar|conteudo\/novo|conteudo\/aprovacoes)(\/|$)/;
function analistaReadable(pathname: string) {
  return pathname.startsWith("/analista/") || (ANALISTA_READ.test(pathname) && !ANALISTA_WRITE.test(pathname));
}

// Contratos (dados pessoais de clientes): admin só em /admin/contratos*, vendedor só em /vendedor/contratos*.
// Marketing, analista e papel trocado caem em "Acesso negado" (403). A liberação do vendedor (soft launch) é checada no servidor.
const CONTRATOS = /^\/(admin|vendedor)\/contratos(\/|$)/;

// Divulgação: cada papel só na própria área (gestão = admin e marketing; leitura = vendedor e analista).
const DIVULGACAO = /^\/(admin|vendedor|marketing|analista)\/divulgacao(\/|$)/;

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  const { pathname } = request.nextUrl;

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    const res = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  if (!user) {
    return pathname === "/login" ? response : redirectTo("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, active")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    return pathname === "/login" ? response : redirectTo("/login");
  }

  const home = profile.role === "financeiro" ? "/financeiro/analises" : `/${profile.role}/dashboard`;
  if (pathname === "/login") return redirectTo(home);

  const negar = () => {
    const url = request.nextUrl.clone();
    url.pathname = "/acesso-negado";
    url.search = "";
    const res = NextResponse.rewrite(url, { status: 403 });
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  // Financeiro: só /financeiro/*. Qualquer outra área (admin, vendedor, marketing, analista, contratos, Michele...) é "acesso negado".
  // E /financeiro/* só abre para financeiro e admin.
  const naAreaFinanceiro = pathname === "/financeiro" || pathname.startsWith("/financeiro/");
  if (profile.role === "financeiro") return naAreaFinanceiro ? response : negar();
  if (naAreaFinanceiro && profile.role !== "admin") return negar();
  if (naAreaFinanceiro) return response;

  const divulgacao = DIVULGACAO.exec(pathname);
  if (divulgacao) {
    const area = divulgacao[1];
    if (profile.role === area) return response;
    // admin e marketing: link da área do outro leva à própria tela de gestão
    const gestor = (r: string) => r === "admin" || r === "marketing";
    return gestor(profile.role) && gestor(area) ? redirectTo(pathname.replace(`/${area}/`, `/${profile.role}/`)) : negar();
  }

  if (CONTRATOS.test(pathname)) {
    const permitido =
      (profile.role === "admin" && pathname.startsWith("/admin/")) || (profile.role === "vendedor" && pathname.startsWith("/vendedor/"));
    if (!permitido) {
      const url = request.nextUrl.clone();
      url.pathname = "/acesso-negado";
      url.search = "";
      const res = NextResponse.rewrite(url, { status: 403 });
      response.cookies.getAll().forEach((c) => res.cookies.set(c));
      return res;
    }
    return response;
  }

  // Analista (somente leitura): só as telas de leitura; escrita, Michele e usuários caem em "acesso negado" (403).
  if (profile.role === "analista") {
    if (analistaReadable(pathname)) return response;
    const url = request.nextUrl.clone();
    url.pathname = "/acesso-negado";
    url.search = "";
    const res = NextResponse.rewrite(url, { status: 403 });
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  }
  if (pathname.startsWith("/analista")) return redirectTo(home);

  // Marketing usa só o próprio painel e as telas compartilhadas de catálogo e manuais.
  const marketingShared =
    /^\/admin\/(catalogo|manuais|conteudo)(\/|$)/.test(pathname) && !/^\/admin\/conteudo\/solicitacoes(\/|$)/.test(pathname);
  if (pathname.startsWith("/admin") && !(profile.role === "admin" || (profile.role === "marketing" && marketingShared))) {
    return redirectTo(home);
  }
  if (pathname.startsWith("/vendedor") && profile.role !== "vendedor") return redirectTo(home);
  if (pathname.startsWith("/marketing") && profile.role !== "marketing") return redirectTo(home);

  return response;
}

// /api/* fica fora do matcher: cada rota faz a própria autenticação (Bearer ou sessão e papel).
export const config = {
  matcher: ["/login", "/admin/:path*", "/vendedor/:path*", "/marketing/:path*", "/analista/:path*", "/financeiro/:path*"],
};
