// SPDX-License-Identifier: MPL-2.0
import java.io.IOException;

public final class YomuEngine {
    public static void main(String[] args) throws ReflectiveOperationException {
        // The desktop bridge holds the pipe open while it owns the engine.
        Thread shutdown = new Thread(() -> {
            try {
                System.in.read();
            } catch (IOException error) {
                System.err.println("Se cerró la comunicación con Yomu-Mihon.");
            }
            System.exit(0);
        }, "yomu-engine-shutdown");
        shutdown.setDaemon(true);
        shutdown.start();

        Class.forName("suwayomi.tachidesk.MainKt").getMethod("main").invoke(null);
    }
}
