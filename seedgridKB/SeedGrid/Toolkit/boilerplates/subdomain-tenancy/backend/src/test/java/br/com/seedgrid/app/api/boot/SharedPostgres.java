package br.com.seedgrid.app.api.boot;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Um unico Postgres (Testcontainers) por execucao do Maven e um banco novo por classe de teste.
 *
 * <p>Por que: subir um contêiner por classe custa uns 7 a 8 segundos cada. Compartilhar o servidor mantem o
 * isolamento (cada classe tem o seu Quarkus e o seu banco, entao nenhum teste enxerga o dado de outro) e tira
 * as subidas repetidas.
 *
 * <p>O estado compartilhado fica em propriedade do sistema (Strings) e nao em campo estatico: o Quarkus recarrega
 * as classes de teste a cada classe, e um campo estatico seria recriado (um contêiner novo por classe, sem ganho).
 *
 * <p>Teste novo (entidade de dominio, fluxo) usa {@code E2ePostgresResource}, ou uma subclasse dela com
 * {@code extra()}; nunca declara o seu proprio {@code PostgreSQLContainer}.
 */
public final class SharedPostgres {
    private static final String URL = "seedgrid.test.pg.url";
    private static final String SEQ = "seedgrid.test.pg.seq";
    private static final String USER = "test";
    private static final String PASSWORD = "test";

    private SharedPostgres() {}

    @SuppressWarnings("resource")
    private static synchronized String base() {
        String url = System.getProperty(URL);
        if (url == null) {
            PostgreSQLContainer<?> container = new PostgreSQLContainer<>("postgres:16-alpine")
                    .withDatabaseName("postgres").withUsername(USER).withPassword(PASSWORD);
            container.start();
            Runtime.getRuntime().addShutdownHook(new Thread(container::stop));
            url = container.getJdbcUrl();
            System.setProperty(URL, url);
        }
        return url;
    }

    /** Cria um banco novo e vazio para a classe e devolve a URL JDBC dele. */
    public static synchronized String newDatabase() {
        String url = base();
        int n = Integer.parseInt(System.getProperty(SEQ, "0")) + 1;
        System.setProperty(SEQ, String.valueOf(n));
        String db = "t" + n;
        try (Connection cn = DriverManager.getConnection(url, USER, PASSWORD); Statement st = cn.createStatement()) {
            st.execute("CREATE DATABASE " + db);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        return url.replaceFirst("/postgres(\\?|$)", "/" + db + "$1");
    }

    /** Servidor sem banco ({@code host:porta}), para quem cria bancos proprios (ex.: um banco por tenant). */
    public static String hostPort() {
        return base().replaceFirst("^jdbc:postgresql://", "").replaceFirst("/.*$", "");
    }

    public static String user() {
        return USER;
    }

    public static String password() {
        return PASSWORD;
    }

    /**
     * Ao fim da classe: apaga todo banco criado (o da classe e os que o produto criou, como o banco de cada tenant,
     * que tem nome fixo). Sem isto, o banco de uma classe sobrevive e a proxima encontra dado de outra.
     */
    public static synchronized void cleanup() {
        try (Connection cn = DriverManager.getConnection(base(), USER, PASSWORD); Statement st = cn.createStatement()) {
            List<String> nomes = new ArrayList<>();
            try (ResultSet rs = st.executeQuery(
                    "SELECT datname FROM pg_database WHERE datname NOT IN ('postgres','template0','template1')")) {
                while (rs.next()) {
                    nomes.add(rs.getString(1));
                }
            }
            for (String nome : nomes) {
                st.execute("DROP DATABASE IF EXISTS \"" + nome + "\" WITH (FORCE)");
            }
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
