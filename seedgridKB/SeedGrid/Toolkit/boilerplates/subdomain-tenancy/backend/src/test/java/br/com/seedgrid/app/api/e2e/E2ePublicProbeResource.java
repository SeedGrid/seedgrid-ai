package br.com.seedgrid.app.api.e2e;

import br.com.seedgrid.security.entities.CompanyAccessMode;
import br.com.seedgrid.security.services.CompanyAccessService;
import io.smallrye.common.annotation.Blocking;
import jakarta.annotation.security.PermitAll;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;

/**
 * Parte PUBLICA da sonda da bateria E2E (so' em teste). Fica sob {@code /public/probe} (prefixo publico de
 * verdade): desde o P216 a security decide rota publica pelo PREFIXO do caminho, nao por substring, entao
 * {@code /probe/public/...} passou a exigir token.
 */
@Path("/public/probe")
@Blocking
public class E2ePublicProbeResource {

    @Inject
    EntityManager em;

    @Inject
    CompanyAccessService companyAccess;

    /**
     * Muda o estado de acesso da empresa NO TENANT do Host, como o billing faria (o servico precisa de uma requisicao
     * real para o tenant ser resolvido). Rota publica de proposito: so' existe em teste.
     */
    @POST
    @Path("/access-mode/{companyPublicId}/{mode}")
    @PermitAll
    @Produces(MediaType.TEXT_PLAIN)
    public String setAccessMode(@PathParam("companyPublicId") String companyPublicId,
            @PathParam("mode") CompanyAccessMode mode) {
        companyAccess.setMode(companyPublicId, mode, "e2e");
        return mode.name();
    }

    /** Sem autenticacao: mostra qual banco a resolucao de tenant escolheu. */
    @GET
    @Path("/anon")
    @PermitAll
    @Transactional
    @Produces(MediaType.TEXT_PLAIN)
    public String anonymous() {
        return currentDatabase();
    }

    private String currentDatabase() {
        return (String) em.createNativeQuery("select current_database()").getSingleResult();
    }
}
