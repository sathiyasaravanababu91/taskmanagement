# Build context is this repository's root — nothing outside it is needed.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY src/TaskManagement.Identity/TaskManagement.Identity.csproj src/TaskManagement.Identity/
RUN dotnet restore src/TaskManagement.Identity/TaskManagement.Identity.csproj

COPY src/TaskManagement.Identity/ src/TaskManagement.Identity/
RUN dotnet publish src/TaskManagement.Identity/TaskManagement.Identity.csproj -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app .

# SQLite file lives on a volume so data survives a container restart.
ENV ASPNETCORE_URLS=http://+:8080 \
    ConnectionStrings__IdentityDb="Data Source=/data/identity.db"
VOLUME /data
EXPOSE 8080

ENTRYPOINT ["dotnet", "TaskManagement.Identity.dll"]
