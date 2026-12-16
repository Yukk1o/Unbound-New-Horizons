import org.objectweb.asm.*;

/** Scope LDLib's renderer resource to client scripts through its own KJSBindings API. */
class RendererBinding {
    public static void main(String[] args) throws Exception {
        ClassReader in = new ClassReader(System.in.readAllBytes());
        ClassWriter out = new ClassWriter(in, 0);
        boolean[] changed = {false};
        in.accept(new ClassVisitor(Opcodes.ASM9, out) {
            @Override public AnnotationVisitor visitAnnotation(String name, boolean visible) {
                AnnotationVisitor annotation = super.visitAnnotation(name, visible);
                if (name.equals("Lcom/lowdragmc/lowdraglib2/integration/kjs/KJSBindings;")) {
                    changed[0] = true;
                    annotation.visit("clientOnly", true);
                }
                return annotation;
            }
        }, 0);
        if (!changed[0]) throw new IllegalStateException("Missing KJSBindings");
        System.out.write(out.toByteArray());
        System.out.flush();
    }
}
