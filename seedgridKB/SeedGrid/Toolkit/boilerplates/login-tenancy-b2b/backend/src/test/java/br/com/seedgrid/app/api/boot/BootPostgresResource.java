package br.com.seedgrid.app.api.boot;

import java.util.HashMap;
import java.util.Map;

import io.quarkus.test.common.QuarkusTestResourceLifecycleManager;

/** Banco novo no Postgres real compartilhado da execucao (Testcontainers, ver SharedPostgres) para o teste que prova que o backend sobe. */
public class BootPostgresResource implements QuarkusTestResourceLifecycleManager {

    @Override
    public Map<String, String> start() {
        String url = br.com.seedgrid.app.api.boot.SharedPostgres.newDatabase();
        Map<String, String> config = new HashMap<>();
        config.put("quarkus.datasource.jdbc.url", url);
        config.put("quarkus.datasource.username", br.com.seedgrid.app.api.boot.SharedPostgres.user());
        config.put("quarkus.datasource.password", br.com.seedgrid.app.api.boot.SharedPostgres.password());
        config.put("quarkus.http.test-port", "0");
        config.put("quarkus.scheduler.start-mode", "halted");
        return config;
    }

    @Override
    public void stop() {
        br.com.seedgrid.app.api.boot.SharedPostgres.cleanup();
    }
}
