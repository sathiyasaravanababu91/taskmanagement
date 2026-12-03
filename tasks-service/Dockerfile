# Build context is this repository's root — nothing outside it is needed.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY src/TaskManagement.Tasks/TaskManagement.Tasks.csproj src/TaskManagement.Tasks/
RUN dotnet restore src/TaskManagement.Tasks/TaskManagement.Tasks.csproj

COPY src/TaskManagement.Tasks/ src/TaskManagement.Tasks/
RUN dotnet publish src/TaskManagement.Tasks/TaskManagement.Tasks.csproj -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app .

# SQLite file lives on a volume so data survives a container restart.
ENV ASPNETCORE_URLS=http://+:8080 \
    ConnectionStrings__TasksDb="Data Source=/data/tasks.db"
VOLUME /data
EXPOSE 8080

ENTRYPOINT ["dotnet", "TaskManagement.Tasks.dll"]
