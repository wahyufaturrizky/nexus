# ---- build ----
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
RUN mvn -B -q dependency:go-offline
COPY src src
RUN mvn -B -q package -DskipTests \
 && java -Djarmode=tools -jar target/identity-service-*.jar extract --destination app \
 && mv app/identity-service-*.jar app/app.jar

# ---- run ----
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /build/app/lib lib
COPY --from=build /build/app/app.jar app.jar
# Never fall back to the "local" profile here: it contains a public dev JWT secret and admin password.
ENV SPRING_PROFILES_ACTIVE=prod
EXPOSE 80
# C1-only JIT + serial GC: faster cold starts, which matter when the function scales to zero.
ENTRYPOINT ["java", "-XX:TieredStopAtLevel=1", "-XX:+UseSerialGC", "-XX:MaxRAMPercentage=70", "-jar", "app.jar"]
